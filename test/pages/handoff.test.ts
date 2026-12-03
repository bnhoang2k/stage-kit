import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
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

type Rect = { x: number; y: number; w: number; h: number };
type HandoffState = { id: string; at: string; p: number; dir: 1 | -1; queued: number; active: boolean };
type State = { t: number; views: { id: string; beat: number; box: Rect | null; side: number; grade: { exposure: number } }[]; handoffs: HandoffState[] };
type Fx = {
  px(x: number, y: number): number[];
  log: { updates: Record<string, number>; resizes: Record<string, number>; enter: Record<string, number>; exit: Record<string, number>; pageWrites: number; eyes: Record<string, number[]> };
  ho: { p: number; queued: number; press(): void; back(): void };
  rerun(kind: "swap" | "fresh"): void;
  errors: string[];
  pg: HTMLElement;
};

const PAGE = "/test/pages/fixtures/handoff.html";

async function open(query = ""): Promise<PageHandle> {
  const h = await openPage(`${server.url}${PAGE}?stage-test&headless${query}`, { viewport: { width: 1200, height: 420 } });
  await h.page.waitForFunction("window.__fx !== undefined && window.__stage !== undefined", undefined, { timeout: 15_000 });
  await frames(h, 4);
  return h;
}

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

const state = (h: PageHandle): Promise<State> => h.stage<State>("state");

/** Holds hand-off `id` at progress `p` (a reverse run at its own progress `p`), lets three frames draw it, and reads the hand-off view. */
async function hold(h: PageHandle, id: string, p: number, reverse = false): Promise<void> {
  await h.page.evaluate(([i, v, r]) => (window as unknown as { __stage: { handoff(a: string, b: number | null, c: boolean): boolean } }).__stage.handoff(i as string, v as number, r as boolean), [id, p, reverse] as const);
  await frames(h, 3);
}

const px = (h: PageHandle, x: number, y: number): Promise<number[]> => h.page.evaluate(([a, b]) => (window as unknown as { __fx: Fx }).__fx.px(a as number, b as number), [x, y] as const);

// The three views are bypass views: raw pixels with no grain or dither, so the only difference between two reads of the same
// picture is the 8-bit rounding of one value. The tolerance is 1/255, one step of an 8-bit channel.
const TOL = 1;
// Where each view's centre and the lit corner quad (0..10% of the box) sit. h at x 40, ra at 400, rb at 760; all at y 40, 300 x 200.
const spots = (x0: number): [number, number][] => [
  [x0 + 150, 140],
  [x0 + 15, 50],
];

async function read(h: PageHandle, x0: number): Promise<number[][]> {
  const out: number[][] = [];
  for (const [x, y] of spots(x0)) out.push(await px(h, x, y));
  return out;
}

function same(got: number[][], want: number[][], tol: number): void {
  got.forEach((g, i) => {
    for (let c = 0; c < 4; c++) expect(Math.abs((g[c] ?? -999) - (want[i]?.[c] ?? 0))).toBeLessThanOrEqual(tol);
  });
}

describe("hand-off", () => {
  it("a side scene reads its own camera in s.camera, not the view's", async () => {
    const h = await open("&cams");
    try {
      await hold(h, "crossfade", 0.5);
      const eyes = await h.page.evaluate(() => (window as unknown as { __fx: Fx }).__fx.log.eyes);
      expect(eyes["sa"]).toEqual([0.2, 0, 1]);
      expect(eyes["sb"]).toEqual([0.3, 0, 1]);
    } finally {
      await h.close();
    }
  });

  it("endpoint-identity: the output is A at p = 0 and B at p = 1", async () => {
    const h = await open();
    try {
      const refA = await read(h, 400);
      const refB = await read(h, 760);
      // The two references differ, so the test can tell A from B.
      expect(Math.abs((refA[0]?.[0] ?? 0) - (refB[0]?.[0] ?? 0))).toBeGreaterThan(50);
      await hold(h, "crossfade", 0);
      same(await read(h, 40), refA, TOL);
      await hold(h, "crossfade", 1);
      same(await read(h, 40), refB, TOL);
    } finally {
      await h.close();
    }
  });

  it("reverse-mirror: a reverse run at 0.3 of its length equals the forward run at 0.7", async () => {
    const h = await open();
    try {
      await hold(h, "crossfade", 0.7);
      const fwd07 = await read(h, 40);
      await hold(h, "crossfade", 0.3);
      const fwd03 = await read(h, 40);
      // The two forward frames differ, so mirroring is not satisfied by accident.
      expect(Math.abs((fwd07[0]?.[0] ?? 0) - (fwd03[0]?.[0] ?? 0))).toBeGreaterThan(10);
      await hold(h, "crossfade", 0.3, true);
      same(await read(h, 40), fwd07, TOL);
    } finally {
      await h.close();
    }
  });

  it("both scenes' update is called each frame during the run, and each gets its progress", async () => {
    const h = await open();
    try {
      const before = await h.page.evaluate(() => {
        const { log } = (window as unknown as { __fx: Fx }).__fx;
        return { a: log.updates["sa"] ?? 0, b: log.updates["sb"] ?? 0 };
      });
      await frames(h, 6);
      const after = await h.page.evaluate(() => {
        const { log, ho } = (window as unknown as { __fx: Fx }).__fx;
        return { a: log.updates["sa"] ?? 0, b: log.updates["sb"] ?? 0, exit: log.exit["sa"] ?? -1, enter: log.enter["sb"] ?? -1, p: ho.p };
      });
      expect(after.a - before.a).toBeGreaterThanOrEqual(6);
      expect(after.b - before.b).toBeGreaterThanOrEqual(6);
      // The same number of updates: neither side idles while the other runs.
      expect(after.a - before.a).toBe(after.b - before.b);
      expect(after.p).toBeGreaterThan(0);
      // Each side got the hand-off's progress, within the frame that was drawn after it.
      expect(after.exit).toBeGreaterThan(0);
      expect(Math.abs(after.exit - after.enter)).toBeLessThan(1e-9);
      expect(after.exit).toBeLessThanOrEqual(after.p);
    } finally {
      await h.close();
    }
  });

  it("a page side's element receives page(p) writes", async () => {
    const h = await open("&page");
    try {
      await hold(h, "page-handoff", 0.4);
      const got = await h.page.evaluate(() => {
        const { pg, log } = (window as unknown as { __fx: Fx }).__fx;
        return { p: pg.dataset["p"], opacity: pg.style.opacity, writes: log.pageWrites };
      });
      expect(Number(got.p)).toBeCloseTo(0.4, 6);
      expect(Number(got.opacity)).toBeCloseTo(0.6, 6);
      expect(got.writes).toBeGreaterThanOrEqual(3);
      // A page side has no texture: the output at p = 1 is B alone, and at p = 0 it is clear.
      await hold(h, "page-handoff", 0);
      expect((await px(h, 190, 140))[3]).toBe(0);
    } finally {
      await h.close();
    }
  });

  /** Waits (in the page, on frames) until the hand-off run is finished, or gone. */
  const finished = (h: PageHandle): Promise<unknown> =>
    h.page.waitForFunction(() => !((window as unknown as { __stage: { state(): State } }).__stage.state().handoffs[0]?.active ?? false), undefined, { timeout: 10_000 });

  it("a finished run keeps drawing its end side: the view never snaps to the host scene", async () => {
    const h = await open("&dur=0.3");
    try {
      const refA = await read(h, 400);
      const refB = await read(h, 760);
      await finished(h);
      // Forward end: B alone, one frame after and a few frames after.
      await frames(h, 1);
      same(await read(h, 40), refB, TOL);
      await frames(h, 3);
      same(await read(h, 40), refB, TOL);
      // Reverse end: A alone.
      await h.page.evaluate(() => (window as unknown as { __fx: Fx }).__fx.ho.back());
      await finished(h);
      await frames(h, 1);
      same(await read(h, 40), refA, TOL);
      await frames(h, 3);
      same(await read(h, 40), refA, TOL);
      // The run is still the view's owner, and the side it no longer draws is freed.
      const s = await state(h);
      expect(s.handoffs).toHaveLength(1);
      expect(view(s, "h").side).toBe(1);
    } finally {
      await h.close();
    }
  });

  it("reduced motion cuts a running hand-off to its end: p 1 forward, 0 in reverse", async () => {
    const h = await open("&dur=30");
    try {
      const refA = await read(h, 400);
      const refB = await read(h, 760);
      // A 30 s run is mid-way at p near 0: the view shows A.
      expect((await state(h)).handoffs[0]?.active).toBe(true);
      await h.page.evaluate(() => (document.documentElement.dataset["motion"] = "reduced"));
      await frames(h, 2);
      expect((await state(h)).handoffs[0]).toMatchObject({ p: 1, active: false });
      same(await read(h, 40), refB, TOL);
      // A reverse run cuts to A.
      await h.page.evaluate(() => (window as unknown as { __fx: Fx }).__fx.ho.back());
      await frames(h, 2);
      expect((await state(h)).handoffs[0]).toMatchObject({ p: 0, active: false });
      same(await read(h, 40), refA, TOL);
    } finally {
      await h.close();
    }
  });

  it("the host scene's own instance, passed as a side, is updated once per frame", async () => {
    const h = await open("&hostside");
    try {
      const before = await h.page.evaluate(() => {
        const { log } = (window as unknown as { __fx: Fx }).__fx;
        return { a: log.updates["sa"] ?? 0, host: log.updates["h"] ?? 0 };
      });
      await frames(h, 6);
      const after = await h.page.evaluate(() => {
        const { log } = (window as unknown as { __fx: Fx }).__fx;
        return { a: log.updates["sa"] ?? 0, host: log.updates["h"] ?? 0 };
      });
      expect(after.a - before.a).toBeGreaterThanOrEqual(6);
      // sa is updated by the run once a frame; the host instance must match it exactly, not double it.
      expect(after.host - before.host).toBe(after.a - before.a);
    } finally {
      await h.close();
    }
  });

  it("the view's grade lerps between the sides' grades, and the end side's rules after", async () => {
    const h = await open("&grades&dur=0.3");
    try {
      const exposure = async (): Promise<number> => view(await state(h), "h").grade.exposure;
      await hold(h, "crossfade", 0);
      expect(await exposure()).toBe(1);
      await hold(h, "crossfade", 0.5);
      expect(await exposure()).toBeCloseTo(2, 9);
      await hold(h, "crossfade", 1);
      expect(await exposure()).toBe(3);
      // Let it go: the run ends at B, and B's grade stays.
      await h.page.evaluate(() => (window as unknown as { __stage: { handoff(a: string, b: null): boolean } }).__stage.handoff("crossfade", null));
      await finished(h);
      await frames(h, 3);
      expect(await exposure()).toBe(3);
      await h.page.evaluate(() => (window as unknown as { __fx: Fx }).__fx.ho.back());
      await finished(h);
      await frames(h, 3);
      expect(await exposure()).toBe(1);
    } finally {
      await h.close();
    }
  });

  it("runs in a row on one view leave the side targets bounded", async () => {
    const h = await open("&dur=0.3");
    try {
      // Pin the run before counting: the page clock clamps a frame to 0.1 s, so three slow frames would finish a 0.3 s run and free a side.
      await h.stage("handoff", "crossfade", 0.5);
      await frames(h, 3);
      expect(view(await state(h), "h").side).toBe(2);
      for (const kind of ["fresh", "swap", "fresh", "fresh"] as const) {
        await h.page.evaluate((k) => (window as unknown as { __fx: Fx }).__fx.rerun(k), kind);
        await frames(h, 3);
        const s = await state(h);
        expect(view(s, "h").side).toBeLessThanOrEqual(2);
        expect(s.handoffs).toHaveLength(1);
      }
    } finally {
      await h.close();
    }
  });

  it("a hand-off that throws is logged once and dropped; another view's run goes on", async () => {
    const h = await open("&bad");
    try {
      await frames(h, 10);
      const errs = await h.page.evaluate(() => (window as unknown as { __fx: Fx }).__fx.errors.filter((e) => e.includes("planted hand-off failure")));
      expect(errs).toHaveLength(1);
      const s = await state(h);
      // Only the good run is left, and it is still advancing.
      expect(s.handoffs.map((x) => x.id)).toEqual(["crossfade"]);
      const p0 = s.handoffs[0]?.p ?? 0;
      await frames(h, 5);
      expect((await state(h)).handoffs[0]?.p ?? 0).toBeGreaterThan(p0);
      // The failed run's view fell back to its own scene (green).
      const g = await px(h, 550, 320);
      expect(g[1]).toBe(255);
      expect(g[0]).toBe(0);
    } finally {
      await h.close();
    }
  });

  it("tap spam queues one step and delivers it once, when the run ends", async () => {
    const h = await open("&dur=0.6");
    try {
      // Hold the run at its start so the presses land during a run, then let it go.
      await hold(h, "crossfade", 0);
      const mid = await h.page.evaluate(() => {
        const { ho } = (window as unknown as { __fx: Fx }).__fx;
        for (let i = 0; i < 20; i++) ho.press();
        return ho.queued;
      });
      expect(mid).toBe(1);
      expect(view(await state(h), "h").beat).toBe(0);
      await h.page.evaluate(() => (window as unknown as { __stage: { handoff(a: string, b: null): boolean } }).__stage.handoff("crossfade", null));
      await h.page.waitForFunction(() => (window as unknown as { __stage: { state(): State } }).__stage.state().handoffs[0]?.active === false, undefined, { timeout: 10_000 });
      const s = await state(h);
      expect(s.handoffs[0]?.queued).toBe(0);
      // Twenty presses became one forward step.
      expect(view(s, "h").beat).toBe(1);
    } finally {
      await h.close();
    }
  });
});

function view(s: State, id: string): State["views"][number] {
  const v = s.views.find((x) => x.id === id);
  if (!v) throw new Error("no view " + id);
  return v;
}
