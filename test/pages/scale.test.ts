// The render scale: slow frames step it down (the governor), a move may draw lower still, and a page at rest draws at full scale.
import { describe, expect, it } from "vitest";
import { waitFrames as frames } from "../../src/checks/check.ts";
import type { PageHandle } from "../../src/checks/harness.ts";
import { GOVERNOR } from "../../src/stage/governor.ts";
import { PUMP, play } from "./pump.ts";
import { openReady, serveRepo } from "./rig.ts";

const server = serveRepo();

type ViewState = { id: string; q: number; target: { w: number; h: number } | null; box: { x: number; y: number; w: number; h: number } | null };
type State = { margin: number; sched: { q: number }; frame: { w: number; h: number } | null; canvas: { w: number; h: number }; views: ViewState[] };

const PAGE = "/test/pages/fixtures/warm.html";
const VIEWPORT = { width: 1280, height: 800 };
const open = (query: string, initScripts: string[] = []): Promise<PageHandle> =>
  openReady(`${server.url}${PAGE}?stage-test&headless${query}`, { viewport: VIEWPORT, initScripts });

const state = (h: PageHandle): Promise<State> => h.stage<State>("state");

/**
 * Waits for the first live frame drawn below scale 1. `before`: the scales of the live frames before it. `ms`: the frame time up to it, added up as the
 * governor does, so a busy machine's longer frames count for what they are, as a count of frames would not.
 */
async function firstStep(h: PageHandle): Promise<{ before: number[]; ms: number }> {
  const found = await h.page.waitForFunction(
    () => {
      const { scales } = (window as unknown as { __fx: { scales: { at: number; q: number }[] } }).__fx;
      const step = scales.findIndex((s) => s.q < 1);
      return step < 0 ? null : scales.slice(0, step + 1);
    },
    undefined,
    { timeout: 15_000 },
  );
  const upTo = (await found.jsonValue()) as { at: number; q: number }[];
  const lengths = upTo.slice(1).map((s, i) => s.at - (upTo[i] as { at: number }).at).filter((ms) => ms <= GOVERNOR.ignoreOver);
  return { before: upTo.slice(0, -1).map((s) => s.q), ms: lengths.reduce((sum, ms) => sum + ms, 0) };
}

describe("move scale", () => {
  it("a moving view's slow frames draw lower; the first still frame draws at the still scale again", async () => {
    const h = await open("&live-sched&slow=30&movescale=0.5&still");
    try {
      // The views answer nothing (they move) and the anchor's frames run 30 ms: two measured frames of at most 200 ms each step the scale down. The
      // average rule waits for 1200 ms of them (GOVERNOR.downAfter), so a step in the first half of that is the move governor's.
      const step = await firstStep(h);
      expect(new Set(step.before)).toEqual(new Set([1]));
      expect(step.ms).toBeLessThan(GOVERNOR.downAfter / 2);
      // The views still move, so the scale stays down.
      await frames(h, 12);
      const moving = await state(h);
      expect(moving.sched.q).toBeLessThan(1);
      const raw = moving.views.find((v) => v.id === "raw") as ViewState;
      expect(raw.q).toBe(moving.sched.q);
      // Still: the views answer `same`. The next frames draw at scale 1 again, with full-size targets.
      await h.page.evaluate(() => {
        (window as unknown as { __still: boolean }).__still = true;
      });
      await h.page.waitForFunction("window.__stage.state().sched.q === 1", undefined, { timeout: 10_000 });
      await frames(h, 3);
      const s = await state(h);
      expect(s.sched.q).toBe(1);
      const r2 = s.views.find((v) => v.id === "raw") as ViewState;
      const box = r2.box as { w: number; h: number };
      const pr = s.canvas.w / VIEWPORT.width;
      expect(r2.target).toEqual({ w: Math.ceil(box.w * pr), h: Math.ceil(box.h * pr) });
      expect(s.frame).toEqual({ w: s.canvas.w, h: s.canvas.h });
    } finally {
      await h.close();
    }
  });

  it("without moveScale the same slow frames keep scale 1 for the first second", async () => {
    const h = await open("&live-sched&slow=30&still");
    try {
      // Slow frames that go on do step it down, by the average rule, after 1200 ms of them (GOVERNOR.downAfter).
      const step = await firstStep(h);
      expect(new Set(step.before)).toEqual(new Set([1]));
      expect(step.ms).toBeGreaterThan(1000);
    } finally {
      await h.close();
    }
  });
});

describe("governor", () => {
  it("slow frames step the render scale down; the canvas keeps its size and a raw view's pixels stay right", async () => {
    const h = await open("&live-sched&slow=30");
    try {
      await h.page.waitForFunction("window.__stage.state().sched.q < 1", undefined, { timeout: 60_000 });
      await frames(h, 5);
      const s = await state(h);
      const q = s.sched.q;
      expect(q).toBe(0.84);
      const raw = s.views.find((v) => v.id === "raw") as ViewState;
      expect(raw.q).toBe(q);
      const box = raw.box as { w: number; h: number };
      const pr = s.canvas.w / VIEWPORT.width;
      // The view's target and the frame target follow the scale; the canvas does not.
      expect(s.frame).toEqual({ w: Math.ceil(s.canvas.w * q), h: Math.ceil(s.canvas.h * q) });
      // The target is the whole pixels the box covers in that frame, at the frame's real size (1076 px for 1280, a hair over 0.84).
      const at = raw.box as { x: number; y: number; w: number; h: number };
      const side = (start: number, size: number, k: number): number => Math.round((start + size) * k) - Math.round(start * k);
      const f = s.frame as { w: number; h: number };
      expect(raw.target).toEqual({
        w: side(at.x, box.w, (f.w / s.canvas.w) * pr),
        h: side(at.y + s.margin, box.h, (f.h / s.canvas.h) * pr),
      });
      expect(s.canvas).toEqual({ w: Math.round(VIEWPORT.width * pr), h: Math.round((VIEWPORT.height + 2 * s.margin) * pr) });
      // The raw view is a solid colour, written linear and unfinished. A pixel well inside it, and one just inside each corner, read the
      // same at this scale as at scale 1 (the reference page gets its frames from the test, 60 a second, so it stays at 1 on a slow machine too).
      const read = (page: PageHandle, x: number, y: number): Promise<number[]> =>
        page.page.evaluate(([a, b]) => (window as unknown as { __px: (x: number, y: number) => number[] }).__px(a as number, b as number), [x, y] as const);
      const ref = await open("&live-sched", [PUMP]);
      try {
        await play(ref, 10 / 60);
        expect((await state(ref)).sched.q).toBe(1);
        for (const [x, y] of [[900, 120], [706, 26], [1094, 214]] as const) {
          const want = await read(ref, x, y);
          const got = await read(h, x, y);
          expect(want[3]).toBe(255);
          for (let i = 0; i < 4; i++) expect(Math.abs((got[i] as number) - (want[i] as number))).toBeLessThanOrEqual(2);
        }
      } finally {
        await ref.close();
      }
    } finally {
      await h.close();
    }
  });

  it("under reduced motion slow frames do not step the render scale down", async () => {
    // The frames come from the test, 33 ms apart, so they are as slow on every machine. A page steps down after 1200 ms at its level
    // (GOVERNOR.downAfter); 120 of these frames are 4 s, three times that.
    const slowFrames = (h: PageHandle): Promise<void> =>
      h.page.evaluate(async () => {
        const w = window as unknown as { __at?: number; __pump(ms: number): void };
        for (let k = 0; k < 120; k++) {
          w.__pump((w.__at = (w.__at ?? 0) + 1000 / 30));
          await new Promise((r) => setTimeout(r));
        }
      });
    const scale = async (reduced: boolean): Promise<number> => {
      const h = await openReady(`${server.url}${PAGE}?stage-test&headless&live-sched`, { viewport: { width: 400, height: 300 }, initScripts: [PUMP] });
      try {
        await h.page.emulateMedia({ reducedMotion: reduced ? "reduce" : "no-preference" });
        await h.page.waitForFunction((on) => (window as unknown as { __stage: { state(): { reduced: boolean } } }).__stage.state().reduced === on, reduced, { timeout: 15_000, polling: 50 });
        await slowFrames(h);
        return (await state(h)).sched.q;
      } finally {
        await h.close();
      }
    };
    expect(await scale(false), "the same frames do step a page with motion down").toBeLessThan(1);
    expect(await scale(true)).toBe(1);
  });

  it("the probe result reports the scale", async () => {
    const h = await open("&live-sched&slow=30");
    try {
      await h.page.waitForFunction("window.__stage.state().sched.q < 1", undefined, { timeout: 60_000 });
      const r = await h.page.evaluate(() => {
        const probe = (window as unknown as { __stage: { probe: { start(): void; stop(): { scale: number } } } }).__stage.probe;
        probe.start();
        return new Promise<number>((resolve) => {
          requestAnimationFrame(() => requestAnimationFrame(() => resolve(probe.stop().scale))); // motion-kit:not-motion
        });
      });
      expect(r).toBe(0.84);
    } finally {
      await h.close();
    }
  });
});
