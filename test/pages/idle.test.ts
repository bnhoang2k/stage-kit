// Idle: a stage whose page is at rest requests no frame and draws nothing, and wakes on anything that can change the picture.
// While it sleeps, the page clock still follows the wall clock, so an input is logged at the time live play had and a seek lands the same picture.
import { describe, expect, it } from "vitest";
import type { PageHandle } from "../../src/checks/harness.ts";
import { CLOCK, play } from "./pump.ts";
import { openReady, serveRepo } from "./rig.ts";

const server = serveRepo();

const PAGE = "/test/pages/fixtures/idle.html";
/** The page time after load at which the tests that expect the stage to stay awake count its frames, s. A stage that will sleep does so by then. */
const SETTLED = 0.8;
/** How long a stage may take to fall asleep before a test calls it awake for good: long, so a loaded machine's slow first frames still fit. */
const SLEEP_LIMIT_MS = 15_000;

/**
 * Waits until the stage reports it sleeps (`state().asleep`), not a fixed time: under load the fixture's first frames can outlast any fixed wait,
 * and a count taken then reads those frames. A stage that never sleeps fails here on the limit.
 */
async function settle(h: PageHandle): Promise<void> {
  await h.page.waitForFunction("window.__stage.state().asleep === true", undefined, { timeout: SLEEP_LIMIT_MS, polling: 50 });
}

const open = (query = "", initScripts: string[] = []): Promise<PageHandle> =>
  openReady(`${server.url}${PAGE}?stage-test&headless${query ? `&${query}` : ""}`, { ready: "window.__fx !== undefined", viewport: { width: 1280, height: 720 }, initScripts });
/**
 * The page with its frames and its clock in the test's hand (pump.ts), 60 frames a second whatever the machine. A stage that asks for no frame gets none.
 * For the cases about which answers keep a stage awake. The cases about the wall clock, and about what wakes a stage, stay live.
 */
const byHand = (query: string): Promise<PageHandle> => open(query, [CLOCK]);

type Count = { frames: number; draws: number };
const counted = (h: PageHandle): Promise<Count> => h.page.evaluate("({ frames: window.__fx.count.frames, draws: window.__fx.count.draws })");
/** The rAF callbacks run and the draw calls made in the next `ms`. */
async function over(h: PageHandle, ms: number): Promise<Count> {
  const a = await counted(h);
  await h.page.waitForTimeout(ms);
  const b = await counted(h);
  return { frames: b.frames - a.frames, draws: b.draws - a.draws };
}
/** The same for the next `s` seconds of a page opened by hand. */
async function played(h: PageHandle, s: number): Promise<Count> {
  const a = await counted(h);
  await play(h, s);
  const b = await counted(h);
  return { frames: b.frames - a.frames, draws: b.draws - a.draws };
}
const pageT = (h: PageHandle): Promise<number> => h.page.evaluate("window.__stage.state().t");
/** The grain and dither seed of the last finishing pass. */
const grainSeed = (h: PageHandle): Promise<number> => h.page.evaluate("window.__stage.state().grainSeed");
type ViewBox = { box: { x: number; y: number } | null; rect: { x: number; y: number } };
const boxes = (h: PageHandle): Promise<ViewBox> =>
  h.page.evaluate(() => {
    const w = window as unknown as { __stage: { state(): { views: { box: { x: number; y: number } | null }[] } }; __fx: { el: HTMLElement } };
    const r = w.__fx.el.getBoundingClientRect();
    return { box: w.__stage.state().views[0]?.box ?? null, rect: { x: r.left, y: r.top } };
  });

describe("idle: a move drawn at the move scale", () => {
  it("the stage does not sleep on a move-scale picture: it draws the still picture at scale 1 first, then sleeps", async () => {
    const h = await open("glide=40&live-sched");
    try {
      await h.page.waitForFunction("window.__stage.state().sched.q < 1", undefined, { timeout: 15_000, polling: 20 });
      await h.page.evaluate(() => {
        (window as unknown as { __gliding: boolean }).__gliding = false;
      });
      await settle(h);
      const s = await h.page.evaluate("window.__stage.state()") as { sched: { q: number }; frame: { w: number; h: number }; canvas: { w: number; h: number } };
      expect(s.sched.q).toBe(1);
      expect(s.frame).toEqual({ w: s.canvas.w, h: s.canvas.h });
    } finally {
      await h.close();
    }
  });
});

describe("idle: the stage sleeps at rest", () => {
  it("at rest the stage requests no frame and makes no draw call for a second", async () => {
    const h = await open();
    try {
      await settle(h);
      expect(await over(h, 1000)).toEqual({ frames: 0, draws: 0 });
    } finally {
      await h.close();
    }
  });

  it("while it sleeps the page clock follows the wall clock", async () => {
    const h = await open();
    try {
      await settle(h);
      const t0 = await pageT(h);
      await h.page.waitForTimeout(1000);
      const t1 = await pageT(h);
      expect(t1 - t0).toBeGreaterThan(0.9);
      expect(t1 - t0).toBeLessThan(1.3);
    } finally {
      await h.close();
    }
  });

  it("a flag set while it sleeps is logged at the wall-clock page time, wakes it to draw the change, and it sleeps again", async () => {
    const h = await open();
    try {
      await settle(h);
      const renders0 = (await h.page.evaluate("window.__fx.log.renders")) as number;
      const t0 = await pageT(h);
      await h.page.waitForTimeout(500);
      const at = await h.page.evaluate(() => {
        const w = window as unknown as { __stage: { state(): { t: number } }; __fx: { stage: { setFlag(n: string, v: boolean): void } } };
        const t = w.__stage.state().t;
        w.__fx.stage.setFlag("open", true);
        return t;
      });
      const logged = ((await h.stage<{ t: number; kind?: string; name?: string }[]>("log")) ?? []).find((e) => e.kind === "flag" && e.name === "open");
      expect(logged?.t, "the flag's logged time is the page time when it was set").toBeCloseTo(at, 2);
      // the page slept through the 500 ms: a frozen clock would have logged the flag at t0
      expect(at - t0).toBeGreaterThan(0.4);
      await h.page.waitForTimeout(300);
      expect((await h.page.evaluate("window.__fx.log.renders")) as number, "the woken frame drew the green picture").toBe(renders0 + 1);
      expect(await over(h, 1000), "asleep again").toEqual({ frames: 0, draws: 0 });
    } finally {
      await h.close();
    }
  });

  it("a scroll while it sleeps wakes it: the drawn box follows the placeholder, then it sleeps again", async () => {
    const h = await open();
    try {
      await settle(h);
      await h.page.evaluate(() => scrollTo({ top: 200, behavior: "instant" }));
      await h.page.waitForTimeout(500);
      const b = await boxes(h);
      expect(b.rect.y).toBe(-160);
      expect(b.box?.y).toBeCloseTo(b.rect.y, 3);
      expect(await over(h, 1000)).toEqual({ frames: 0, draws: 0 });
    } finally {
      await h.close();
    }
  });

  it("a style change that moves the placeholder wakes it, and the drawn box follows", async () => {
    const h = await open();
    try {
      await settle(h);
      await h.page.evaluate(() => void ((document.getElementById("wrap") as HTMLElement).style.left = "140px"));
      await h.page.waitForTimeout(300);
      const b = await boxes(h);
      expect(b.rect.x).toBe(140);
      expect(b.box?.x).toBeCloseTo(140, 3);
    } finally {
      await h.close();
    }
  });

  it("a CSS transition that moves the placeholder's parent keeps it awake while it runs, so the drawn box follows every frame", async () => {
    const h = await open();
    try {
      await settle(h);
      await h.page.evaluate(() => {
        const wrap = document.getElementById("wrap") as HTMLElement;
        wrap.style.transition = "left 800ms linear";
        wrap.style.left = "440px";
      });
      const mid = await over(h, 400);
      expect(mid.frames, "frames while the transition runs").toBeGreaterThan(5);
      const b = await boxes(h);
      expect(b.rect.x).toBeGreaterThan(40);
      expect(b.rect.x).toBeLessThan(440);
      // the box read in the last frame trails the live rect by at most one frame of an 800 ms, 400 px glide
      expect(Math.abs((b.box?.x ?? 0) - b.rect.x)).toBeLessThan(40);
      await h.page.waitForTimeout(900);
      expect((await boxes(h)).box?.x).toBeCloseTo(440, 3);
      expect(await over(h, 1000), "asleep once it ended").toEqual({ frames: 0, draws: 0 });
    } finally {
      await h.close();
    }
  });

  it("a time beat in its hold keeps it awake until the sheet ends, then it sleeps", async () => {
    const h = await byHand("hold");
    try {
      await play(h, 0.4);
      expect((await played(h, 0.4)).frames, "the first beat's hold (0.3 to 0.9 s)").toBe(24);
      await play(h, 1.3);
      expect(await h.page.evaluate("window.__stage.state().views[0].beat")).toBe(1);
      expect(await played(h, 1)).toEqual({ frames: 0, draws: 0 });
    } finally {
      await h.close();
    }
  });

  it("a player with a step hook keeps it awake; one whose hooks answer rest() lets it sleep", async () => {
    const busy = await byHand("player");
    try {
      await play(busy, SETTLED);
      expect((await played(busy, 0.5)).frames).toBe(30);
    } finally {
      await busy.close();
    }
    const resting = await byHand("player=rest");
    try {
      await play(resting, SETTLED);
      expect(await played(resting, 1)).toEqual({ frames: 0, draws: 0 });
    } finally {
      await resting.close();
    }
  });

  it("a scene that answers rest (it moves on its own clock) keeps it awake", async () => {
    const h = await byHand("sway");
    try {
      await play(h, SETTLED);
      expect((await played(h, 0.5)).frames).toBe(30);
    } finally {
      await h.close();
    }
  });

  it("ambient motion: a view that answers `rest` keeps one grain seed frame to frame, and the stage stays awake", async () => {
    const h = await byHand("sway");
    try {
      await play(h, SETTLED);
      const s0 = await grainSeed(h);
      expect((await played(h, 0.5)).frames).toBe(30);
      expect(await grainSeed(h)).toBe(s0);
    } finally {
      await h.close();
    }
  });

  it("real change: a view that answers neither `same` nor `rest` gets a new grain seed every frame", async () => {
    const h = await byHand("move");
    try {
      await play(h, SETTLED);
      const s0 = await grainSeed(h);
      expect((await played(h, 0.5)).frames).toBe(30);
      expect((await grainSeed(h)) - s0).toBe(30);
    } finally {
      await h.close();
    }
  });

  it("`restGrain: \"live\"`: a view whose rest motion covers the picture keeps live grain", async () => {
    const h = await byHand("sway=live");
    try {
      await play(h, SETTLED);
      const s0 = await grainSeed(h);
      expect((await played(h, 0.5)).frames).toBe(30);
      expect((await grainSeed(h)) - s0).toBe(30);
    } finally {
      await h.close();
    }
  });

  it("a finished hand-off: its end side's answer is the view's, for the sleep, the grain and the gate alike", async () => {
    // The end side answers `same`: the page sleeps, and the state says so.
    const still = await open("handoff");
    try {
      await settle(still);
      const v = await still.stage<{ views: { same: boolean; restSince: number | null }[] }>("state");
      expect(v.views[0]).toMatchObject({ same: true });
      expect(v.views[0]!.restSince).not.toBeNull();
    } finally {
      await still.close();
    }
    // The end side answers `rest`: the stage stays awake and the grain keeps its seed, as on a view with no hand-off.
    const sway = await byHand("handoff&sway");
    try {
      await play(sway, SETTLED);
      const s0 = await grainSeed(sway);
      expect((await played(sway, 0.5)).frames).toBe(30);
      expect(await grainSeed(sway)).toBe(s0);
    } finally {
      await sway.close();
    }
  });

  it("a hidden tab while it sleeps: the hidden time is not counted on the page clock", async () => {
    const h = await open();
    try {
      await settle(h);
      const d = await h.page.evaluate(async () => {
        const w = window as unknown as { __stage: { state(): { t: number } } };
        const t0 = w.__stage.state().t;
        Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
        document.dispatchEvent(new Event("visibilitychange"));
        await new Promise((r) => setTimeout(r, 600));
        delete (document as unknown as { hidden?: boolean }).hidden;
        document.dispatchEvent(new Event("visibilitychange"));
        return w.__stage.state().t - t0;
      });
      expect(d).toBeLessThan(0.15);
    } finally {
      await h.close();
    }
  });

  it("a seek after a rest and a flag lands the picture live play had", async () => {
    const h = await open();
    try {
      await settle(h);
      const renders0 = (await h.page.evaluate("window.__fx.log.renders")) as number;
      await h.page.evaluate("window.__fx.stage.setFlag('open', true)");
      // the flag wakes it: wait for the frame that draws the change, then for sleep again
      await h.page.waitForFunction(`window.__fx.log.renders > ${renders0}`, undefined, { timeout: SLEEP_LIMIT_MS, polling: 50 });
      await settle(h);
      const center = (): Promise<number[]> =>
        h.page.evaluate(() => {
          const t = (window as unknown as { __stage: { target(id: string): { w: number; h: number; data: ArrayLike<number> } | null } }).__stage.target("a");
          if (!t) return [];
          const i = (Math.floor(t.h / 2) * t.w + Math.floor(t.w / 2)) * 4;
          return [t.data[i], t.data[i + 1], t.data[i + 2], t.data[i + 3]].map((v) => Math.round((v ?? 0) * 1000) / 1000);
        });
      const live = await center();
      const t = await pageT(h);
      await h.stage("seek", t * 1000);
      expect(await center()).toEqual(live);
      expect(live[1]).toBeGreaterThan(live[0] ?? 1);
    } finally {
      await h.close();
    }
  });
});
