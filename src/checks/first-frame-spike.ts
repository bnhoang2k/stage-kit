import type { Check, GateCtx } from "./check.js";
import { FRAME_WAIT_MS, NoFrameError, loaded, waitFrames } from "./check.js";
import { unpictured } from "./view-page.js";

/** The first frame must be under 3 times the median frame. */
const TIMES = 3;

/** src: `test/pages/warm.test.ts` `walkIn`: 40 quiet frames before the view comes in, and 40 after it. */
const QUIET_FRAMES = 40;

/**
 * The baseline is the median of at most this many gaps after the three around the first frame, counting only gaps in which the stage ran a frame.
 * src: `test/pages/warm.test.ts` `walkIn`, which took 30 before the entry until the stage slept at rest (the frames before the entry are then the
 * bare browser's, not the stage's).
 */
const MEDIAN_FRAMES = 30;

/** Fewer drawn gaps than this after the entry and the time is not judged (a warning says so). A proposal: a median of fewer is one frame's noise. */
const MIN_DRAWN = 5;

/** `steady` is null when the stage drew fewer than `MIN_DRAWN` frames after the entry. */
type Entry = { id: string; first: number; steady: number | null; drawn: number; built: number };

const median = (xs: number[]): number => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? 0;

/**
 * The steady frame after an entry: the median of the gaps that follow the three around the first frame (`at - 2` to `at`), counting only gaps in
 * which the stage ran a frame (`drew[k]`), at most `MEDIAN_FRAMES` of them. The entry's own gaps are left out, so the spike never raises its own
 * baseline; the gaps the stage slept through are left out, so a page at rest is compared with its own drawing, not with a bare browser frame.
 */
export function steadyAfter(iv: readonly number[], drew: readonly boolean[], at: number): { steady: number | null; drawn: number } {
  const kept: number[] = [];
  for (let k = at + 1; k < iv.length && kept.length < MEDIAN_FRAMES; k++) if (drew[k]) kept.push(iv[k] as number);
  return { steady: kept.length >= MIN_DRAWN ? median(kept) : null, drawn: kept.length };
}

/**
 * Walks one page with the live scheduler on (`?live-sched`): every view that is outside the window at scroll 0 is scrolled to within one screen
 * (its top 1.5 windows down, as `warm.test.ts` does), given until its warm-up reports done (or the gate's 15 s bound), then 40 quiet frames, then scrolled into the window.
 * Frame times are the gaps between the browser's own frame callbacks; each gap also notes whether the stage ran a frame in it (`__stage.frames()`).
 * Returns, per view, the longest gap around its first drawn frame and the steady gap after it (`steadyAfter`), and as `held` the views the scheduler did not
 * update in the window. One that it did and that never drew is an error.
 */
async function walk(ctx: GateCtx): Promise<{ entries: Entry[]; inFirst: string[]; held: string[]; warnings: string[] }> {
  const h = await ctx.open("live-sched");
  try {
    await loaded(h);
    await h.page.evaluate(() => {
      type Original = { requestAnimationFrame(cb: FrameRequestCallback): number };
      const w = window as unknown as {
        __stage: { frames(): number };
        __stageOriginals?: Original;
        __gateFrames: { iv: number[]; drew: boolean[]; last: number | null; count: number };
      };
      const raf = w.__stageOriginals?.requestAnimationFrame ?? requestAnimationFrame.bind(window);
      w.__gateFrames = { iv: [], drew: [], last: null, count: w.__stage.frames() };
      // Gap k runs from this callback's frame k to frame k + 1; the stage's frame in frame k (whose cost lands in gap k) is counted by frame k + 1.
      const tick = (t: number): void => {
        const f = w.__gateFrames;
        const n = w.__stage.frames();
        if (f.last !== null) {
          f.iv.push(t - f.last);
          f.drew.push(n !== f.count);
        }
        f.count = n;
        f.last = t;
        raf(tick);
      };
      raf(tick);
    });
    await waitFrames(h, 3);
    const views = await h.page.evaluate((only) => {
      const stage = (window as unknown as { __stage: { state(): { views: { id: string }[]; margin?: number }; element(i: string): Element | null } }).__stage;
      const margin = stage.state().margin ?? 0;
      return stage.state().views.filter((v) => !only || only.includes(v.id)).map((v) => ({ id: v.id, top: (stage.element(v.id) as Element).getBoundingClientRect().top + scrollY, h: innerHeight, margin }));
    }, ctx.views);
    const entries: Entry[] = [];
    const warnings: string[] = [];
    const inFirst: string[] = [];
    const held: string[] = [];
    for (const v of views.sort((a, b) => a.top - b.top)) {
      // A view in the first window, or in the margin below it, is drawn from the start and never "entered".
      if (v.top < v.h + v.margin) {
        inFirst.push(v.id);
        continue;
      }
      // The quiet spot sits half a window below the drawn band (the window plus the stage's margin), so the view is not drawn there at any margin.
      await h.page.evaluate((y) => scrollTo({ top: y, behavior: "instant" }), Math.max(0, v.top - 1.5 * v.h - v.margin));
      await waitFrames(h, 3);
      await h.page
        .waitForFunction((id) => (window as unknown as { __stage: { state(): { views: { id: string; warm: string }[] } } }).__stage.state().views.find((x) => x.id === id)?.warm === "done", v.id, { timeout: FRAME_WAIT_MS, polling: 100 })
        .catch(() => warnings.push(`first-frame-spike: view "${v.id}" did not finish its warm-up within 15 s, so its first frame was measured without one`));
      await waitFrames(h, QUIET_FRAMES);
      // The scroll, the wait for the first update, and the quiet frames after it run in one call in the page, so no message to the gate lands in the measured frames.
      const r = await h.page.evaluate(
        ({ id, y, limit, after }) =>
          new Promise<{ at: number; iv: number[]; drew: boolean[]; built: number } | { mode: string } | "stalled">((resolve) => {
            type Original = { requestAnimationFrame(cb: FrameRequestCallback): number };
            type St = { t: number; programs: number; scheduler: { ran: string[] }; handoffs: { at: string }[]; views: { id: string; mode: string; box: { x: number; y: number; w: number; h: number } | null }[] };
            const w = window as unknown as { __stage: { state(): St }; __stageOriginals?: Original; __gateFrames: { iv: number[]; drew: boolean[] } };
            const raf = w.__stageOriginals?.requestAnimationFrame ?? requestAnimationFrame.bind(window);
            const before = w.__stage.state().programs;
            scrollTo({ top: y, behavior: "instant" });
            let at = -1;
            let built = 0;
            let lastT = w.__stage.state().t;
            let lastAt = performance.now();
            const startedAt = lastAt;
            const tick = (): void => {
              const s = w.__stage.state();
              if (s.t !== lastT) {
                lastT = s.t;
                lastAt = performance.now();
              }
              const view = s.views.find((x) => x.id === id);
              const b = view?.box;
              // A view whose picture a hand-off run owns never lists in `ran` (the run steps its two sides, not the view's own scene), so for it the view being in "update" mode is the same sign.
              const updated = s.scheduler.ran.includes(id) || (view?.mode === "update" && s.handoffs.some((x) => x.at === id));
              // The stage's frame has run before this callback: the view is in the window and its scene really updated this frame (a warm-up draw is not an update).
              if (at < 0 && b && updated && b.y < innerHeight && b.y + b.h > 0 && b.x < innerWidth && b.x + b.w > 0) at = w.__gateFrames.iv.length;
              // The programs built by the end of the entry window (the gap after the first frame), not 40 frames later.
              if (at >= 0 && built === 0 && w.__gateFrames.iv.length >= at + 2) built = s.programs - before + 1;
              if (at >= 0 && w.__gateFrames.iv.length >= at + after) return resolve({ at, iv: [...w.__gateFrames.iv], drew: [...w.__gateFrames.drew], built: built - 1 });
              // A view something else keeps from updating the whole time never enters.
              if (at < 0 && view && view.mode !== "update" && performance.now() - startedAt > limit && performance.now() - lastAt <= limit) return resolve({ mode: view.mode });
              // The view never counted as updated within the bound: a named failure, never a wait for ever.
              if (performance.now() - lastAt > limit || (at < 0 && performance.now() - startedAt > limit)) return resolve("stalled");
              raf(tick);
            };
            raf(tick);
          }),
        { id: v.id, y: Math.max(0, v.top - v.h / 2), limit: FRAME_WAIT_MS, after: QUIET_FRAMES },
      );
      if (r === "stalled") throw new NoFrameError();
      if ("mode" in r) {
        held.push(unpictured(v.id, r.mode));
        continue;
      }
      const { at, iv, drew, built } = r;
      // src: `test/pages/warm.test.ts` `walkIn`: the draw's cost lands in one of the three gaps `iv.slice(at - 2, at + 1)`.
      const first = Math.max(...iv.slice(at - 2, at + 1));
      const { steady, drawn } = steadyAfter(iv, drew, at);
      if (steady === null) warnings.push(`first-frame-spike: the stage drew ${drawn} frame${drawn === 1 ? "" : "s"} after view "${v.id}" entered, too few for a steady frame, so its first frame's time was not judged`);
      entries.push({ id: v.id, first, steady, drawn, built });
    }
    return { entries, inFirst, held, warnings };
  } finally {
    await h.close();
  }
}

/**
 * Passes when the first frame after a view enters the window is under 3 times the steady frame (the median of the frames the stage drew after the
 * entry, `steadyAfter`) and no new program was built as it came in (two separate failure lines). The page runs with the live scheduler on, so the
 * stage warms a view before it comes in (the fault this check catches is a scene that builds a material only when it first draws live). A view in the first
 * window at load never enters, so with no view outside it the check is `n/a`. It walks the views listed at load: one that is made
 * later is printed as untested.
 */
export const check: Check = {
  name: "first-frame-spike",
  subject: "view",
  async run(ctx) {
    const first = await walk(ctx);
    const none = Object.fromEntries(first.inFirst.map((id) => [id, "in the first window when the page loads, so it never enters"]));
    if (first.entries.length === 0 && first.held.length === 0) return { failures: [], tested: [], none, na: "every view listed at load is in the first window, so none of them enters later" };
    const slow = (e: Entry): boolean => e.steady !== null && !(e.first < TIMES * e.steady);
    // A program built as a view comes in is its own failure, as `warm.test.ts` asserts it apart from the time.
    const failures = first.entries.filter((e) => e.built > 0).map((e) => `first-frame-spike: ${e.built} new program${e.built === 1 ? " was" : "s were"} built as view "${e.id}" came in; build them in warm-up`);
    const lines = (list: Entry[]): string[] => list.filter(slow).map((e) => `first-frame-spike: the first frame after view "${e.id}" entered took ${e.first.toFixed(1)} ms, not under ${TIMES} times the steady frame the stage drew after it (${(e.steady ?? 0).toFixed(1)} ms)`);
    failures.push(...lines(first.entries));
    return { failures, warnings: first.warnings, untested: first.held, tested: first.entries.map((e) => e.id), none };
  },
};
