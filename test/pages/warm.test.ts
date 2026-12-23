import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeBrowser, openPage } from "../../src/checks/harness.ts";
import type { PageHandle } from "../../src/checks/harness.ts";
import { serve } from "../../src/checks/serve.ts";
import { steadyAfter } from "../../src/checks/first-frame-spike.ts";

const ROOT = path.resolve(import.meta.dirname, "../..");
let server: Awaited<ReturnType<typeof serve>>;

beforeAll(async () => {
  server = await serve(ROOT);
});
afterAll(async () => {
  await closeBrowser();
  await server.close();
});

type ViewState = { id: string; mode: string; p: number[]; parked: boolean; warm: string; q: number; target: { w: number; h: number } | null; box: { x: number; y: number; w: number; h: number } | null };
type State = { t: number; margin: number; programs: number; sched: { on: boolean; q: number }; frame: { w: number; h: number } | null; canvas: { w: number; h: number }; views: ViewState[] };
type Fx = { frames: { intervals: number[]; drew: boolean[]; n: number }; firstLiveAt: number; warmDraws: number; liveDraws: number; firstLive: { counter: number; y: number } | null; warmUpdates: Record<string, number>; fromCalls: Record<string, number>; ho: { resizes: { w: number; h: number }[]; resets: number }; errors: string[] };

const PAGE = "/test/pages/fixtures/warm.html";
const VIEWPORT = { width: 1280, height: 800 };

async function open(query: string): Promise<PageHandle> {
  const h = await openPage(`${server.url}${PAGE}?stage-test&headless${query}`, { viewport: VIEWPORT });
  await h.page.waitForFunction("window.__fx !== undefined && window.__stage !== undefined", undefined, { timeout: 15_000 });
  return h;
}

const state = (h: PageHandle): Promise<State> => h.stage<State>("state");
const fx = (h: PageHandle): Promise<Fx> => h.page.evaluate(() => (window as unknown as { __fx: Fx }).__fx);
const lit = (s: State): ViewState => s.views.find((v) => v.id === "lit") as ViewState;

/** Waits for n new stage frames (the page clock `t` moving), not for wall time. */
function frames(h: PageHandle, n: number): Promise<void> {
  return h.page.evaluate(
    (count) =>
      new Promise<void>((resolve) => {
        const st = (window as unknown as { __stage: { state(): { t: number } } }).__stage;
        let last = st.state().t;
        let seen = 0;
        const tick = (): void => {
          const t = st.state().t;
          if (t !== last) {
            last = t;
            seen++;
          }
          if (seen >= count) resolve();
          else requestAnimationFrame(tick); // motion-kit:not-motion
        };
        requestAnimationFrame(tick); // motion-kit:not-motion
      }),
    n,
  );
}

const scrollTo = (h: PageHandle, y: number): Promise<void> => h.page.evaluate((top) => window.scrollTo({ top, behavior: "instant" }), y);

/** Polls the page until the view `id` reports `warm: "done"` (or the time runs out, which fails the caller's next check). */
async function warmDone(h: PageHandle): Promise<void> {
  await h.page.waitForFunction(
    "window.__stage.state().views.find((v) => v.id === 'lit').warm === 'done'",
    undefined,
    { timeout: 60_000 },
  );
}


/**
 * The walk of the first-frame test: the view starts parked far down, scrolls to within one screen and is warmed, then scrolls into the
 * window. Returns the program counts before and after its first live frame, and the frame intervals around that frame.
 */
async function walkIn(h: PageHandle): Promise<{ parked: ViewState; before: number; after: number; first: number; steady: number; warmDraws: number }> {
  await frames(h, 6);
  const parked = lit(await state(h));
  // Within one screen: the view's top is 3000 - 1800 = 1200 px down, 400 px past the 800 px window.
  await scrollTo(h, 1800);
  await warmDone(h);
  const before = (await state(h)).programs;
  const warmDraws = (await fx(h)).warmDraws;
  // Quiet frames first: the stage may sleep through them, so the steady rate is read after the entry (`steadyAfter`).
  await frames(h, 40);
  await scrollTo(h, 2600);
  await h.page.waitForFunction("window.__fx.liveDraws > 0", undefined, { timeout: 30_000 });
  await frames(h, 40);
  const f = await fx(h);
  const after = (await state(h)).programs;
  const at = f.firstLiveAt;
  const iv = f.frames.intervals;
  // The recorder's interval k runs from its frame k to frame k + 1, so the draw's cost lands in one of three intervals around `at`.
  const first = Math.max(...iv.slice(at - 2, at + 1));
  // The steady rate: the intervals after the three around the first live frame in which the stage drew, as the gate's first-frame-spike reads it.
  const steady = steadyAfter(iv, f.frames.drew, at).steady ?? Number.NaN;
  return { parked, before, after, first, steady, warmDraws };
}

describe("warm-up, parking", () => {
  it("first-frame-spike: a warmed view scrolled into the window draws its first frame in under 3 times the steady frame the stage draws after it, with no new program", async () => {
    const h = await open("&live-sched");
    try {
      const r = await walkIn(h);
      expect(r.parked.parked || r.parked.mode === "park").toBe(true);
      expect(r.warmDraws).toBeGreaterThan(0);
      // The direct check: nothing compiled on the first live frame. Timing alone would flake on a loaded machine.
      expect(r.after).toBe(r.before);
      // The timing check: the first draw takes under 3 times a steady one.
      expect(r.first).toBeLessThan(3 * r.steady);
      expect((await fx(h)).errors).toEqual([]);
    } finally {
      await h.close();
    }
  });

  it("a build denied part-way through a warm-up holds its draws until it is admitted again (the admission gates every warm draw, not only the first)", async () => {
    // A past regression: a view began its warm-up before a section opened, and kept drawing a heavy sheet each frame through
    // the section's play although admission denies it a build then.
    const h = await open("&live-sched&deny-mid");
    try {
      await frames(h, 6);
      await scrollTo(h, 1800);
      await h.page.waitForFunction("window.__fx.warmDraws >= 1", undefined, { timeout: 30_000 });
      await frames(h, 20);
      expect((await fx(h)).warmDraws, "no warm draw while the build is denied").toBe(1);
      expect(lit(await state(h)).warm, "the warm-up waits, it does not end").toBe("running");
      await h.page.evaluate(() => (window as unknown as { __fx: { busy(v: boolean): void } }).__fx.busy(false));
      await warmDone(h);
      const f = await fx(h);
      expect(f.warmDraws, "the warm-up goes on once admitted").toBeGreaterThan(1);
      expect(f.errors).toEqual([]);
    } finally {
      await h.close();
    }
  });

  it("a view a hand-off owns is never warmed: scrolled near and off the window and back, its sides keep their real box and state", async () => {
    const h = await open("&live-sched&ho");
    try {
      // At scroll 0 `ho` is within one screen and off it, with a run that owns its picture.
      await frames(h, 30);
      const near = await fx(h);
      const ho = (await state(h)).views.find((v) => v.id === "ho") as ViewState;
      expect(ho.warm).toBe("none");
      expect(near.warmUpdates["ho"] ?? 0).toBe(0);
      expect(near.ho.resizes).toEqual([]);
      expect(near.ho.resets).toBe(0);
      // Into the window: both sides are sized to the real box (500 x 300) and nothing was reset.
      await scrollTo(h, 1000);
      await frames(h, 20);
      const back = await fx(h);
      expect(back.ho.resizes.length).toBeGreaterThan(0);
      expect(back.ho.resizes.every((r) => r.w === 500 && r.h === 300)).toBe(true);
      expect(back.ho.resets).toBe(0);
      // Out again and back: still never warmed.
      await scrollTo(h, 0);
      await frames(h, 20);
      expect(((await state(h)).views.find((v) => v.id === "ho") as ViewState).warm).toBe("none");
    } finally {
      await h.close();
    }
  });

  it("the arriving hand-off is warmed: with it declared, the first frame of the real run adds no program", async () => {
    const h = await open("&live-sched&arrive&enter-mat");
    try {
      await scrollTo(h, 1800);
      await warmDone(h);
      await scrollTo(h, 2600);
      await h.page.waitForFunction("window.__fx.liveDraws > 0", undefined, { timeout: 30_000 });
      await frames(h, 20);
      const before = (await state(h)).programs;
      await h.page.evaluate(() => (window as unknown as { __fx: { runArrive(): void } }).__fx.runArrive());
      await frames(h, 12);
      expect((await state(h)).programs).toBe(before);
      expect((await fx(h)).errors).toEqual([]);
    } finally {
      await h.close();
    }
  });

  it("warm-up never calls the from scene of the arriving hand-off, and its programs are still warmed", async () => {
    // The from scene is the scene of another view, far down the page: only a stray caller can reach it.
    const h = await open("&live-sched&arrive-live&enter-mat");
    try {
      await scrollTo(h, 1800);
      await warmDone(h);
      expect((await fx(h)).warmDraws).toBeGreaterThan(0);
      expect((await fx(h)).fromCalls).toEqual({ resize: 0, exit: 0, enter: 0, update: 0, render: 0, reset: 0 });
      await scrollTo(h, 2600);
      await h.page.waitForFunction("window.__fx.liveDraws > 0", undefined, { timeout: 30_000 });
      await frames(h, 20);
      const before = (await state(h)).programs;
      await h.page.evaluate(() => (window as unknown as { __fx: { runArrive(): void } }).__fx.runArrive());
      await frames(h, 12);
      expect((await state(h)).programs).toBe(before);
      expect((await fx(h)).fromCalls).toEqual({ resize: 0, exit: 0, enter: 0, update: 0, render: 0, reset: 0 });
    } finally {
      await h.close();
    }
  });

  it("control for the arriving hand-off: with no declaration nothing is warmed, and the real run compiles on its first frames", async () => {
    const h = await open("&live-sched&enter-mat");
    try {
      await scrollTo(h, 1800);
      await warmDone(h);
      await scrollTo(h, 2600);
      await h.page.waitForFunction("window.__fx.liveDraws > 0", undefined, { timeout: 30_000 });
      await frames(h, 20);
      const before = (await state(h)).programs;
      await h.page.evaluate(() => (window as unknown as { __fx: { runArrive(): void } }).__fx.runArrive());
      await frames(h, 12);
      expect((await state(h)).programs).toBeGreaterThan(before);
    } finally {
      await h.close();
    }
  });

  it("a warmed view's first live frame has the scene state an unwarmed view's has, after a full warm-up and after one cut short", async () => {
    const cold = await open("");
    let want: { counter: number; y: number } | null;
    try {
      await scrollTo(cold, 2600);
      await cold.page.waitForFunction("window.__fx.liveDraws > 0", undefined, { timeout: 30_000 });
      want = (await fx(cold)).firstLive;
    } finally {
      await cold.close();
    }
    expect(want).toEqual({ counter: 1, y: 1.01 });
    // Warm-up runs to its end, then the view scrolls in.
    const full = await open("&live-sched");
    try {
      await scrollTo(full, 1800);
      await warmDone(full);
      await scrollTo(full, 2600);
      await full.page.waitForFunction("window.__fx.liveDraws > 0", undefined, { timeout: 30_000 });
      expect((await fx(full)).firstLive).toEqual(want);
    } finally {
      await full.close();
    }
    // The view scrolls into the window after warm-up drew once and before it ended.
    const cut = await open("&live-sched");
    try {
      await scrollTo(cut, 1800);
      await cut.page.waitForFunction("window.__fx.warmDraws >= 1", undefined, { timeout: 30_000 });
      await scrollTo(cut, 2600);
      await cut.page.waitForFunction("window.__fx.liveDraws > 0", undefined, { timeout: 30_000 });
      const f = await fx(cut);
      expect(f.warmDraws).toBeGreaterThanOrEqual(1);
      expect(f.firstLive).toEqual(want);
    } finally {
      await cut.close();
    }
  });

  it("warm-up reaches a material that shows only in a later beat (programs grow while the view is still off screen)", async () => {
    const h = await open("&live-sched");
    try {
      await frames(h, 6);
      const start = (await state(h)).programs;
      await scrollTo(h, 1800);
      await warmDone(h);
      const s = await state(h);
      expect(s.programs).toBeGreaterThan(start);
      // The view has not drawn for real: warm-up used a scratch target, the view's own is still unmade.
      expect(lit(s).target).toBeNull();
      expect((await fx(h)).liveDraws).toBe(0);
    } finally {
      await h.close();
    }
  });

  it("a parked view's beat clock does not advance on the park frame, its target shrinks to 2 x 2, and it comes back with no compile", async () => {
    const h = await open("&live-sched");
    try {
      await scrollTo(h, 1800);
      await warmDone(h);
      await scrollTo(h, 2600);
      await h.page.waitForFunction("window.__fx.liveDraws > 0", undefined, { timeout: 30_000 });
      await frames(h, 20);
      const programs = (await state(h)).programs;
      const p1 = lit(await state(h)).p[0] as number;
      expect(p1).toBeGreaterThan(0);
      // One evaluate: read p, scroll far, wait for the next stage frame, read p again. No frame can fall between the first read and the scroll.
      const park = await h.page.evaluate(
        () =>
          new Promise<{ before: number; after: number; mode: string }>((resolve) => {
            const st = (window as unknown as { __stage: { state(): State } }).__stage;
            const read = (): { t: number; p: number; mode: string } => {
              const s = st.state();
              const v = s.views.find((x) => x.id === "lit") as ViewState;
              return { t: s.t, p: v.p[0] as number, mode: v.mode };
            };
            const first = read();
            window.scrollTo({ top: 0, behavior: "instant" });
            const tick = (): void => {
              const now = read();
              if (now.t === first.t) requestAnimationFrame(tick); // motion-kit:not-motion
              else resolve({ before: first.p, after: now.p, mode: now.mode });
            };
            requestAnimationFrame(tick); // motion-kit:not-motion
          }),
      );
      expect(park.mode).toBe("park");
      expect(park.after).toBe(park.before);
      // A few frames later it is still where it was, and its target is 2 x 2.
      await frames(h, 10);
      const parked = lit(await state(h));
      expect(parked.p[0]).toBe(park.before);
      expect(parked.target).toEqual({ w: 2, h: 2 });
      // Back in the window: it carries on from where it stopped (no jump), and nothing compiles.
      await scrollTo(h, 2600);
      await frames(h, 30);
      const back = lit(await state(h));
      expect(back.mode).toBe("update");
      expect(back.p[0]).toBeGreaterThan(park.before);
      expect((back.p[0] as number) - park.before).toBeLessThan(0.05);
      expect((await state(h)).programs).toBe(programs);
    } finally {
      await h.close();
    }
  });

  it("stays off under ?headless alone: the far view never parks and never warms", async () => {
    const h = await open("");
    try {
      await frames(h, 20);
      const s = await state(h);
      expect(s.sched.on).toBe(false);
      expect(lit(s).warm).toBe("none");
      expect(lit(s).parked).toBe(false);
      await scrollTo(h, 1800);
      await frames(h, 20);
      expect(lit(await state(h)).warm).toBe("none");
    } finally {
      await h.close();
    }
  });
});

describe("a view that declares maxRatio", () => {
  // maxRatio sets only the ratio a scene draws its own side targets at (ctx.pixelRatio()). The warm-up
  // scratch is the size the view's own target is, and the camera's `dpr` is the stage's ratio, as the view target's: a fix that sized them from
  // ctx.pixelRatio() would warm at the wrong cost and hand guests the wrong pixel box. At dpr 3 the stage draws at 3;
  // `lit` declares 2.5, so ctx.pixelRatio() reads 2.5.
  it("warms in a scratch the size of its own target, and its camera reads the stage's ratio, not ctx.pixelRatio()", async () => {
    const h = await openPage(`${server.url}${PAGE}?stage-test&headless&live-sched&maxratio=2.5`, { viewport: VIEWPORT, deviceScaleFactor: 3 });
    try {
      await h.page.waitForFunction("window.__fx !== undefined && window.__stage !== undefined", undefined, { timeout: 15_000 });
      await frames(h, 6);
      await scrollTo(h, 1800);
      await warmDone(h);
      await scrollTo(h, 2600);
      await h.page.waitForFunction("window.__fx.liveDraws > 0", undefined, { timeout: 30_000 });
      await frames(h, 4);
      const s = await state(h);
      const f = await h.page.evaluate(() => (window as unknown as { __fx: { lit: { warmTarget: { w: number; h: number } | null; warmDpr: number; liveDpr: number; ratio: number } } }).__fx.lit);
      const stageRatio = s.canvas.w / VIEWPORT.width;
      expect(stageRatio, "the stage draws at the device's ratio").toBeCloseTo(3, 2);
      expect(f.ratio, "ctx.pixelRatio(): maxRatio under the device's 3").toBe(2.5);
      expect(f.warmTarget, "the warm-up drew").not.toBeNull();
      expect(f.warmTarget, "the scratch is the size of the view's own target").toEqual(lit(s).target);
      const t = lit(s).target as { w: number; h: number };
      expect(Math.abs(t.w - 600 * stageRatio), "the view target is the 600 x 400 box at the stage's ratio").toBeLessThanOrEqual(1);
      expect(Math.abs(t.h - 400 * stageRatio)).toBeLessThanOrEqual(1);
      expect(f.warmDpr, "the warm draw's camera").toBeCloseTo(stageRatio, 2);
      expect(f.liveDpr, "the live draw's camera").toBeCloseTo(stageRatio, 2);
    } finally {
      await h.close();
    }
  });
});

describe("move scale", () => {
  it("a moving view's slow frames draw lower; the first still frame draws at the still scale again", async () => {
    const h = await open("&live-sched&slow=30&movescale=0.5&still");
    try {
      // The views answer nothing (they move) and the anchor's frames run 30 ms: the move governor steps down within a few frames.
      // 12 frames of at least 30 ms: under the 1200 ms the rest governor waits before its first step, so only the move governor can have stepped.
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
      await frames(h, 20);
      expect((await state(h)).sched.q).toBe(1);
    } finally {
      await h.close();
    }
  });
});

describe("shader checks", () => {
  it("checkShaderErrors: false is ignored under ?headless, so a test still sees a shader's error", async () => {
    const h = await open("&shaders=off");
    try {
      const on = await h.page.evaluate(() => (window as unknown as { __shaderChecks: () => boolean }).__shaderChecks());
      expect(on).toBe(true);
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
      // same at this scale as at scale 1 (the reference page has no slow frames, so it stays at 1).
      const read = (page: PageHandle, x: number, y: number): Promise<number[]> =>
        page.page.evaluate(([a, b]) => (window as unknown as { __px: (x: number, y: number) => number[] }).__px(a as number, b as number), [x, y] as const);
      const ref = await open("&live-sched");
      try {
        await frames(ref, 10);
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
    const h = await open("&live-sched&slow=30");
    try {
      await h.page.emulateMedia({ reducedMotion: "reduce" });
      await h.page.waitForFunction("window.__stage.state().reduced === true", undefined, { timeout: 15_000 });
      // The plain slow page steps down after 1200 ms at its level (GOVERNOR.downAfter); 120 frames at 30 ms is 3.6 s, three times that.
      await frames(h, 120);
      expect((await state(h)).sched.q).toBe(1);
    } finally {
      await h.close();
    }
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
