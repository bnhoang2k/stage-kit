import type { Check, GateCtx, SubjectFinding } from "./check.js";
import { exercised, loadLog, readLoaded, readState, waitFrames } from "./check.js";
import { MAX_LOG_MOMENTS, gapsOf, logMoments, momentsOf } from "./moments.js";

type Taken = {
  hash: string;
  /** Each wanted view's own target, hashed (FNV-1a over its bytes); "none" while the view has no target. */
  targets: Record<string, string>;
  /** The CSS transitions and animations under a clocked element that run on the document timeline after the seek: `selector, property`. */
  running: string[];
  state: unknown;
};

/**
 * The moments the seek checks go to, in milliseconds: the one `--seek-ms` names, or the midpoint and end of every beat the page's cue sheets
 * (each view's and each page player's) play on their own. Empty when the sheets play nothing by themselves.
 *
 * With `--log`, the moments on the log's own clock come from `logMoments` (one in each gap between the viewer's inputs, and one after the last
 * input once the page has settled). A log with more gaps than fit is thinned, and `thinned` says so.
 */
export async function seekMoments(ctx: GateCtx): Promise<number[]> {
  if (ctx.seekMs !== null) return [ctx.seekMs];
  const h = await ctx.open();
  try {
    if (ctx.log && ctx.log.length > 0) {
      const last = Math.max(...ctx.log.map((e) => e.t));
      await loadLog(h, ctx.log);
      await h.stage("seek", Math.round(last * 1000));
      const s = await readState(h);
      const settle = Math.max(0, ...momentsOf([...s.views.filter((v) => ctx.wants(v.id)).map((v) => v.sheet), ...s.players] as never));
      return logMoments(ctx.log, settle);
    }
    const s = await readLoaded(h);
    return momentsOf([...s.views.map((v) => v.sheet), ...s.players] as never);
  } finally {
    await h.close();
  }
}

/** The answer of a seek check on a page whose sheets play nothing by themselves: n/a, for the views it lists at load. */
export async function noMoments(ctx: GateCtx): Promise<SubjectFinding> {
  const h = await ctx.open();
  try {
    const none = Object.fromEntries((await readLoaded(h)).views.map((v) => [v.id, "no beat of its sheet plays on its own"]));
    return { failures: [], tested: [], none, na: "no beat of the page's cue sheets plays on its own, so there is no moment to seek to (pass --seek-ms to name one)" };
  } finally {
    await h.close();
  }
}

/** What the thinning of a long log's moments left out (`logMoments`), as the gate's `untested` phrase. Empty when nothing was. */
export function thinned(ctx: GateCtx): string[] {
  if (ctx.seekMs !== null || !ctx.log) return [];
  const gaps = gapsOf(ctx.log).length;
  const left = gaps - (MAX_LOG_MOMENTS - 1);
  return left > 0 ? [`${left} of the log's ${gaps} gaps between inputs (at most ${MAX_LOG_MOMENTS} moments are sought; --seek-ms names another)`] : [];
}

/**
 * Seeks to `ms` in two fresh pages (one has run 2 live frames, the other 6, so a seek that leaks the live run shows) and says how they differ.
 * With `--log`, each page loads the log first. `tested` gets the wanted views the seeked page exercised (`exercised`), not those it only lists.
 */
async function twice(ctx: GateCtx, ms: number, tested: Set<string>): Promise<string[]> {
  const taken: Taken[] = [];
  const late = new Set<string>();
  for (const live of [2, 6]) {
    const h = await ctx.open();
    try {
      await loadLog(h, ctx.log);
      await waitFrames(h, live);
      await h.stage("seek", ms);
      const hash = await h.page.evaluate(() => {
        // The stage's own canvas: its holder hangs off <html> after <body>, so a page canvas (a section's own 2D or WebGL canvas) comes first
        // in document order, and which one depends on what the page has mounted by then.
        const canvas = document.querySelector("[data-stage-kit] > canvas") as HTMLCanvasElement | null;
        if (!canvas) throw new Error("seek-twice: the page has no stage canvas ([data-stage-kit] > canvas)");
        const gl = canvas.getContext("webgl2") as WebGL2RenderingContext;
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        const bytes = new Uint8Array(canvas.width * canvas.height * 4);
        gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
        let x = 0x811c9dc5;
        for (const b of bytes) {
          x ^= b;
          x = Math.imul(x, 0x01000193);
        }
        return (x >>> 0).toString(16);
      });
      const s = await readState(h);
      for (const label of s.pending.late) late.add(label);
      for (const v of s.views) if (ctx.wants(v.id) && exercised(s, v.id)) tested.add(v.id);
      // Each wanted view's own target: a view the cut hides (opacity 0) leaves no trace on the stage canvas, so only its target shows a stray draw.
      const ids = s.views.filter((v) => ctx.wants(v.id)).map((v) => v.id);
      const { targets, running } = await h.page.evaluate((wanted) => {
        const st = (window as unknown as { __stage: { target(id: string): { data: Float32Array } | null; clocked(): Element[] } }).__stage;
        const fnv = (bytes: Uint8Array): string => {
          let x = 0x811c9dc5;
          for (const b of bytes) {
            x ^= b;
            x = Math.imul(x, 0x01000193);
          }
          return (x >>> 0).toString(16);
        };
        const targets: Record<string, string> = {};
        for (const id of wanted) {
          const t = st.target(id);
          targets[id] = t ? fnv(new Uint8Array(t.data.buffer, t.data.byteOffset, t.data.byteLength)) : "none";
        }
        // Only the page's CSS (a CSSTransition or CSSAnimation, as the stage's own adoption tests), and only one that still runs on its own clock.
        const css = (a: Animation): boolean => "transitionProperty" in a || "animationName" in a;
        const name = (el: Element): string => el.tagName.toLowerCase() + (el.id ? `#${el.id}` : "") + [...el.classList].map((c) => `.${c}`).join("");
        const running: string[] = [];
        for (const root of st.clocked()) {
          for (const a of root.getAnimations({ subtree: true })) {
            if (!css(a) || a.playState !== "running") continue;
            const el = (a.effect as KeyframeEffect | null)?.target;
            const prop = "transitionProperty" in a ? (a as unknown as { transitionProperty: string }).transitionProperty : (a as unknown as { animationName: string }).animationName;
            running.push(`${el ? name(el) : "?"}, ${prop}`);
          }
        }
        return { targets, running: [...new Set(running)] };
      }, ids);
      taken.push({
        hash,
        targets,
        running,
        state: JSON.stringify({
          t: s.t,
          views: s.views.map((v) => ({ id: v.id, beat: v.beat, p: v.p, box: v.box, mode: v.mode })),
          handoffs: s.handoffs,
          reduced: s.reduced,
          hygiene: s.hygiene,
        }),
      });
    } finally {
      await h.close();
    }
  }
  const [a, b] = taken as [Taken, Taken];
  const failures: string[] = [];
  // Work the pending barrier gave up on: the seek went on without it, so the moment it lands at is the wall clock's, not the page clock's.
  for (const label of late) failures.push(`seek-twice: seek(${ms}): pending work "${label}" never settled (Stage.pending), so the seek did not wait for it`);
  if (a.hash !== b.hash) failures.push(`seek-twice: seek(${ms}) in two fresh pages gave different pixels (hash ${a.hash} then ${b.hash})`);
  for (const id of Object.keys(a.targets)) {
    if (a.targets[id] !== b.targets[id]) failures.push(`seek-twice: seek(${ms}) view "${id}" target differs (hash ${a.targets[id]} then ${b.targets[id]})`);
  }
  for (const r of new Set([...a.running, ...b.running])) failures.push(`seek-twice: after seek(${ms}) an animation under a bound element runs on its own clock (${r})`);
  if (a.state !== b.state) failures.push(`seek-twice: seek(${ms}) in two fresh pages gave different page state`);
  return failures;
}

/**
 * Passes when `seek(ms)` gives identical pixels and identical page state in two fresh pages, at the midpoint and the end of every beat the page's
 * cue sheets play on their own (or at the one moment `--seek-ms` names). The pixels are the whole drawing buffer of the stage's canvas (never a
 * canvas of the page's own), hashed in the page (FNV-1a); the page state is the page clock, each view's beat, progress, box and mode, the
 * hand-offs, the reduced flag and the hygiene list. Each wanted view's own target is hashed too (a view the cut hides leaves no trace on the canvas), and
 * a CSS transition or animation under a bound element that still runs on its own clock after the seek fails (the stage should have it on the page clock). The first moment that fails is the one named.
 */
export const check: Check = {
  name: "seek-twice",
  subject: "view",
  async run(ctx) {
    const moments = await seekMoments(ctx);
    if (moments.length === 0) return noMoments(ctx);
    const tested = new Set<string>();
    for (const ms of moments) {
      const failures = await twice(ctx, ms, tested);
      if (failures.length > 0) return { failures, tested: [...tested] };
    }
    return { failures: [], tested: [...tested], untested: thinned(ctx) };
  },
};
