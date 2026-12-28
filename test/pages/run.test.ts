// What a hand-off costs while it waits for its view, and after it has ended. A run that waits moves nothing, so the page around it sleeps, keeps its
// full sharpness and lets `s.slow` go; a run that has ended on a still scene draws nothing more. A restored graphics context keeps the run's scenes.
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runGate } from "../../src/checks/gate.ts";
import { closeBrowser, openPage } from "../../src/checks/harness.ts";
import type { PageHandle } from "../../src/checks/harness.ts";
import { serve } from "../../src/checks/serve.ts";

const ROOT = path.resolve(import.meta.dirname, "../..");
let server: Awaited<ReturnType<typeof serve>>;

beforeAll(async () => {
  server = await serve(ROOT);
});
afterAll(async () => {
  await closeBrowser();
  await server.close();
});

const PAGE = "test/pages/fixtures/run.html";
/** How long a stage may take to fall asleep before a test calls it awake for good: long, so a loaded machine's slow first frames still fit. */
const SLEEP_LIMIT_MS = 15_000;

type Run = { p: number; active: boolean; running: boolean };
type State = { t: number; asleep: boolean; slow: boolean; sched: { q: number }; handoffs: Run[]; views: { id: string; side: number; same: boolean }[] };
type Fx = { enter: number[]; renders: Record<string, number>; passes: number; late: number; made: number };

async function open(query = ""): Promise<PageHandle> {
  const h = await openPage(`${server.url}/${PAGE}?stage-test&headless${query}`, { viewport: { width: 1000, height: 600 } });
  await h.page.waitForFunction("window.__fx !== undefined", undefined, { timeout: 15_000 });
  return h;
}
const until = (h: PageHandle, what: string): Promise<unknown> => h.page.waitForFunction(what, undefined, { timeout: SLEEP_LIMIT_MS, polling: 20 });
const asleep = (h: PageHandle): Promise<unknown> => until(h, "window.__stage.state().asleep === true");
const state = (h: PageHandle): Promise<State> => h.stage<State>("state");
const fx = (h: PageHandle): Promise<Fx> => h.page.evaluate("({ enter: window.__fx.enter, renders: { ...window.__fx.renders }, passes: window.__fx.passes, late: window.__fx.late, made: window.__fx.made })");
const px = (h: PageHandle, x: number, y: number): Promise<number[]> => h.page.evaluate(`window.__fx.px(${x}, ${y})`);

describe("a hand-off that waits for its view", () => {
  for (const [where, query, letGo] of [
    ["below the window", "", "scrollTo({ top: 2400, behavior: 'instant' })"],
    ["held by a rule", "&near&held", "window.__fx.stage.setFlag('free', true)"],
  ] as const) {
    it(`${where}: the page falls asleep, and the run plays from 0 once its view comes in`, async () => {
      const h = await open(query);
      try {
        await asleep(h);
        const s = await state(h);
        expect(s.handoffs[0]).toMatchObject({ p: 0, active: true, running: false });
        expect((await fx(h)).enter, "the run took no step").toEqual([]);
        const frames = await h.stage<number>("frames");
        await h.page.waitForTimeout(600);
        expect(await h.stage<number>("frames"), "frames in 600 ms of sleep").toBe(frames);

        await h.page.evaluate(letGo);
        await until(h, "window.__stage.state().handoffs[0].active === false");
        const { enter } = await fx(h);
        // A frame moves the page clock 0.05 s at most, so the first step of the 1 s run is at most 0.05: the time asleep is not in it.
        expect(enter[0]).toBeLessThanOrEqual(0.05 + 1e-9);
        expect(enter.at(-1)).toBe(1);
        expect(enter).toEqual([...enter].sort((a, b) => a - b));
        await asleep(h);
      } finally {
        await h.close();
      }
    });
  }

  it("a slow move beside it steps the render scale down by the average rule, and at rest the scale is 1 and s.slow is off", async () => {
    const h = await open("&live-sched&busy=40");
    try {
      // 40 ms a frame is over the average rule's 21 ms. The other rule is off (no `moveScale`).
      await until(h, "window.__stage.state().sched.q < 1 && window.__stage.state().slow === true");
      await h.page.evaluate("void (window.__fx.busy = false)");
      await asleep(h);
      const s = await state(h);
      expect(s.sched.q).toBe(1);
      expect(s.slow).toBe(false);
      expect(s.handoffs[0]).toMatchObject({ p: 0, active: true, running: false });
    } finally {
      await h.close();
    }
  });

  it("the gate's rest check tests such a page: it passes, and is not left out", async () => {
    const r = await runGate({ root: ROOT, page: PAGE, checks: ["rest"] });
    expect(r.failures).toEqual([]);
    expect(r.na).toEqual([]);
    expect(r.ran).toEqual(["rest"]);
  });

  it("a run in play is running, and keeps the page awake", async () => {
    const h = await open("&near&dur=30");
    try {
      await until(h, "window.__stage.state().handoffs[0].p > 0");
      expect((await state(h)).handoffs[0]).toMatchObject({ active: true, running: true });
      const frames = await h.stage<number>("frames");
      await h.page.waitForTimeout(600);
      expect((await h.stage<number>("frames")) - frames).toBeGreaterThan(5);
      expect((await state(h)).asleep).toBe(false);
    } finally {
      await h.close();
    }
  });
});

/** The middle of view `run` under ?near. */
const MID = [550, 140] as const;
const BLUE = [0, 0, 255, 255];
const GREEN = [0, 255, 0, 255];
const ended = (h: PageHandle): Promise<unknown> => until(h, "window.__stage.state().handoffs[0].active === false && window.__stage.state().views.find((v) => v.id === 'run').same");

describe("a hand-off that has ended on a still scene", () => {
  it("is not drawn again while another view moves, and draws once when its scene changes or its box does", async () => {
    const h = await open("&near&dur=0.3&busy=1");
    try {
      await ended(h);
      const before = await fx(h);
      const frames = await h.stage<number>("frames");
      await h.page.waitForTimeout(500);
      expect((await h.stage<number>("frames")) - frames, "the page draws on: view `top` moves").toBeGreaterThan(5);
      const after = await fx(h);
      expect(after.enter.length, "its scene is still asked each frame").toBeGreaterThan(before.enter.length + 5);
      expect({ end: after.renders["end"], passes: after.passes }).toEqual({ end: before.renders["end"], passes: before.passes });
      expect(await px(h, ...MID)).toEqual(BLUE);

      await h.page.evaluate("window.__fx.paint(0x00ff00)");
      await until(h, `window.__fx.renders.end > ${after.renders["end"]}`);
      await h.page.waitForTimeout(200);
      const painted = await fx(h);
      expect({ end: painted.renders["end"], passes: painted.passes }).toEqual({ end: after.renders["end"]! + 1, passes: after.passes + 1 });
      expect(await px(h, ...MID)).toEqual(GREEN);

      await h.page.evaluate("void (document.getElementById('run').style.width = '200px')");
      await until(h, `window.__fx.renders.end > ${painted.renders["end"]}`);
      await h.page.waitForTimeout(200);
      expect((await fx(h)).renders["end"]).toBe(painted.renders["end"]! + 1);
      expect(await px(h, 595, 140)).toEqual(GREEN);
      expect((await px(h, 605, 140))[3]).toBe(0);
    } finally {
      await h.close();
    }
  });
});

describe("a lost graphics context comes back under a hand-off", () => {
  for (const [when, dur, ready] of [
    ["in the middle of its run", 60, "window.__stage.state().handoffs[0].p > 0.001"],
    ["after its end", 0.3, "window.__stage.state().handoffs[0].active === false && window.__stage.state().asleep"],
  ] as const) {
    it(`${when}: it draws the scenes it had, builds none that nobody sees, and frees every target with its view`, async () => {
      /** The textures on the card after the run's view is gone, on a page that lost its context `rounds` times. */
      const leftAfter = async (rounds: number): Promise<{ left: number; log: Fx }> => {
        const h = await open(`&near&sides&dur=${dur}`);
        try {
          await until(h, ready);
          const side = (await state(h)).views.find((v) => v.id === "run")!.side;
          const p0 = (await state(h)).handoffs[0]!.p;
          const drawn: number[] = [];
          for (let i = 0; i < rounds; i++) {
            await h.page.evaluate("window.__fx.lose()");
            const s = await state(h);
            expect(s.handoffs[0]!.p, "the run goes on from where it was").toBeGreaterThanOrEqual(p0);
            expect(s.views.find((v) => v.id === "run")!.side, "the targets the view owns").toBe(side);
            drawn.push(await h.page.evaluate("window.__fx.textures()"));
          }
          expect(new Set(drawn).size, `textures on the card after each round: ${drawn.join(", ")}`).toBeLessThanOrEqual(1);
          await h.page.evaluate("window.__fx.paint(0x00ff00)");
          await h.page.waitForTimeout(200);
          const [r, g, b] = await px(h, ...MID);
          expect(b, "the end side is repainted: no blue is left").toBe(0);
          if (dur < 1) expect([r, g]).toEqual([0, 255]);
          else expect(r).toBeGreaterThan(200);
          await h.page.evaluate("window.__fx.view.dispose()");
          await h.page.waitForTimeout(200);
          return { left: await h.page.evaluate("window.__fx.textures()"), log: await fx(h) };
        } finally {
          await h.close();
        }
      };
      const never = await leftAfter(0);
      const thrice = await leftAfter(3);
      expect(thrice.log).toMatchObject({ made: 1, late: 0 });
      expect(thrice.left, "textures left once the view is gone").toBe(never.left);
    });
  }
});
