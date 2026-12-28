import type { Check } from "./check.js";
import { FRAME_WAIT_MS, playLog } from "./check.js";
import { DEFAULT_HOLD } from "../clock/beat-clock.js";
import { SCROLL_SETTLE, movingOver } from "../stage/idle.js";

/** The window after rest in which no rAF callback may run, ms (motion-kit's own rest check uses the same second). */
const REST_WINDOW_MS = 1000;

/** Rest is 3 reads in a row with nothing moving, 50 ms apart. */
const REST_READS = 3;
const READ_MS = 50;

/**
 * The least the page clock moves before the wait gives up, s: as long as the clock holds a landed beat (`DEFAULT_HOLD`). A frame moves it 0.1 s at most,
 * so where a scene takes 2 s a frame in software, 15 s on the wall are not one second of the page.
 */
const LEAST_PAGE_S = DEFAULT_HOLD;

/** Where a running hand-off is taken before the wait: its last thousandth, which it then plays by itself, so what it does at its end is live. */
const NEARLY_OVER = 0.999;

/**
 * What the check reads from the page: the stage's facts, not its own word (`asleep`). The page is at rest when every view's scene answered `same`
 * with its clock still (or the view is held or parked), every page player is still, no hand-off is running (one that waits for its view is not), no page
 * animation runs on the page clock or, over a view, on the document's own clock (the stage's own rule, `movingOver`: an endless spinner elsewhere keeps
 * nothing awake), nothing is pending, and the page has not scrolled for `SCROLL_SETTLE`.
 */
type Facts = {
  t: number;
  scrolledAt: number | null;
  pending: { count: number };
  pageAnimations: number;
  handoffs: { running: boolean }[];
  playersStill: boolean[];
  views: { id: string; mode: string; same: boolean; still: boolean; restSince: number | null }[];
};

/** Why the page is not at rest now, or null when it is. Also used for the n/a line. */
function notAtRest(s: Facts, animated: boolean): string | null {
  if (s.pending.count > 0) return "work is pending";
  if (s.handoffs.some((h) => h.running)) return "a hand-off runs";
  if (s.pageAnimations > 0 || animated) return "a CSS or script animation runs";
  if (s.playersStill.some((x) => !x)) return "a page player moves (or has a step hook and no rest())";
  if (s.scrolledAt !== null && s.t - s.scrolledAt <= SCROLL_SETTLE) return "the page scrolls";
  for (const v of s.views) {
    if (v.mode === "hold" || v.mode === "park") continue;
    if (!v.still) return `view "${v.id}"'s beat clock still moves`;
    if (!v.same) return `view "${v.id}" answers ${v.restSince !== null ? "rest (it moves on its clock)" : "neither same nor rest"}`;
  }
  return null;
}

/**
 * Fails a page whose stage keeps running frames or drawing once the page is at rest. The page loads with its own work done (with `--log`, the log plays
 * to its end), each hand-off that runs is taken to its last thousandth (`NEARLY_OVER`: a film of a minute would outlast the wait), and the check waits
 * up to 15 s, longer on a page that draws slowly (`LEAST_PAGE_S`), for the stage's facts to say rest (`notAtRest`) on 3 reads in a row. It then counts,
 * over the next second, the rAF callbacks the kit runs (through the gate's original `requestAnimationFrame`, which only the kit calls) and the WebGL
 * draw calls. Any is a failure. A page that never comes to rest (a scene that sways on its clock, a run that never ends) has nothing to test: `n/a`,
 * with the first reason.
 */
export const check: Check = {
  name: "rest",
  subject: "page",
  async run(ctx) {
    // The wait below is for the page to settle, not for its models: without a log it starts once they are in (`openAt`).
    const h = ctx.log ? await ctx.open() : await ctx.openAt(null);
    try {
      if (ctx.log) await playLog(h, ctx.log);
      const start = Date.now();
      let quiet = 0;
      let why: string | null = "the page has not loaded";
      /** The page clock at the first read and at the last, s, and when it last moved: one that stands for 15 s is a stage that has stopped. */
      let from: number | null = null;
      let at = 0;
      let movedAt = start;
      while (Date.now() - start < FRAME_WAIT_MS || (at - (from ?? at) < LEAST_PAGE_S && Date.now() - movedAt < FRAME_WAIT_MS)) {
        const views = await h.page.evaluateHandle(() => {
          const { __stage: stage } = window as unknown as { __stage: { state(): { views: { id: string }[] }; element(id: string): Element | null } };
          return stage.state().views.flatMap((v) => stage.element(v.id) ?? []);
        });
        const animated = await h.page.evaluate(movingOver, views);
        await views.dispose();
        const s = await h.page.evaluate((near) => {
          type Run = { id: string; at: string; running: boolean; dir: 1 | -1 };
          type Stage = { state(): { handoffs: Run[] }; handoff(id: string, u: number | null, reverse: boolean): boolean };
          const w = window as unknown as { __stage: Stage; __gateEnded?: Set<string> };
          const s = w.__stage.state();
          const ended = (w.__gateEnded ??= new Set());
          for (const { id, at, running, dir } of s.handoffs) {
            // Once each: a run that starts again after its end is a page that does not come to rest. One that waits for its view is left waiting.
            if (!running || ended.has(`${at} ${id}`)) continue;
            ended.add(`${at} ${id}`);
            w.__stage.handoff(id, near, dir === -1);
            w.__stage.handoff(id, null, dir === -1);
          }
          return s as unknown;
        }, NEARLY_OVER);
        const { t } = s as Facts;
        from ??= t;
        if (t > at) movedAt = Date.now();
        at = t;
        why = notAtRest(s as Facts, animated);
        quiet = why === null ? quiet + 1 : 0;
        if (quiet >= REST_READS) break;
        await h.page.waitForTimeout(READ_MS);
      }
      if (quiet < REST_READS) return { failures: [], na: `the page did not come to rest within ${Math.floor((Date.now() - start) / 1000)} s (${why})` };
      const counted = await h.page.evaluate(
        (ms) =>
          new Promise<{ frames: number; draws: number; t: number }>((resolve) => {
            type Original = { requestAnimationFrame(cb: FrameRequestCallback): number };
            const w = window as unknown as { __stage: { state(): { t: number } }; __stageOriginals?: Original };
            const t = w.__stage.state().t;
            let frames = 0;
            let draws = 0;
            const holder: Original = w.__stageOriginals ?? (window as unknown as Original);
            const raf = holder.requestAnimationFrame;
            holder.requestAnimationFrame = (cb) =>
              raf.call(window, (ts: number) => {
                frames++;
                cb(ts);
              });
            const gl2 = WebGL2RenderingContext.prototype as unknown as Record<string, (...a: unknown[]) => unknown>;
            const names = ["drawArrays", "drawElements", "drawArraysInstanced", "drawElementsInstanced", "drawRangeElements", "blitFramebuffer", "clear"];
            const real = names.map((n) => gl2[n] as (...a: unknown[]) => unknown);
            names.forEach((n, i) => {
              gl2[n] = function (this: unknown, ...a: unknown[]) {
                draws++;
                return (real[i] as (...a: unknown[]) => unknown).apply(this, a);
              };
            });
            setTimeout(() => {
              holder.requestAnimationFrame = raf;
              names.forEach((n, i) => (gl2[n] = real[i] as (...a: unknown[]) => unknown));
              resolve({ frames, draws, t });
            }, ms);
          }),
        REST_WINDOW_MS,
      );
      if (counted.frames === 0 && counted.draws === 0) return { failures: [] };
      return {
        failures: [
          `rest: the page came to rest at ${counted.t.toFixed(2)} s, and in the second after it the stage ran ${counted.frames} frame${counted.frames === 1 ? "" : "s"} and made ${counted.draws} draw call${counted.draws === 1 ? "" : "s"}; at rest it must run none`,
        ],
      };
    } finally {
      await h.close();
    }
  },
};
