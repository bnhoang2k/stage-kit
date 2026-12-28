import type { Check, GateCtx, SubjectFinding } from "./check.js";
import { exercised, loadLog, oncePerRun, readState, waitFrames } from "./check.js";
import type { PageHandle } from "./harness.js";
import { MAX_LOG_MOMENTS, gapsOf, logMoments, momentsOf, quartersOf } from "./moments.js";
import { pictured } from "./view-page.js";

type Taken = {
  /** The works the pending barrier gave up on (`Stage.pending`). */
  late: string[];
  hash: string;
  /** Each wanted view's own target, hashed (FNV-1a over its bytes); "none" while the view has no target. */
  targets: Record<string, string>;
  /** The CSS transitions and animations under a clocked element that run on the document timeline after the seek: `selector, property`. */
  running: string[];
  state: unknown;
};

/** The quarter points of the hand-offs that run from load, for the seek checks. None with `--log`, whose moments stand between its inputs, nor with `--seek-ms`. */
export const filmMoments = async (ctx: GateCtx): Promise<number[]> => (ctx.seekMs !== null || ctx.log ? [] : quartersOf((await ctx.atLoad()).handoffs));

/**
 * The moments the seek checks go to, in milliseconds: the one `--seek-ms` names, or the midpoint and end of every beat the page's cue sheets
 * (each view's and each page player's) play on their own. Empty when the sheets play nothing by themselves.
 *
 * With `--log`, the moments on the log's own clock come from `logMoments` (one in each gap between the viewer's inputs, and one after the last
 * input once the page has settled). A log with more gaps than fit is thinned, and `thinned` says so.
 */
export const seekMoments = oncePerRun(async (ctx: GateCtx): Promise<number[]> => {
  if (ctx.seekMs !== null) return [ctx.seekMs];
  if (!ctx.log || ctx.log.length === 0) {
    const s = await ctx.atLoad();
    return momentsOf([...s.views.map((v) => v.sheet), ...s.players] as never);
  }
  const h = await ctx.open();
  try {
    const last = Math.max(...ctx.log.map((e) => e.t));
    await loadLog(h, ctx.log);
    await h.stage("seek", Math.round(last * 1000));
    const s = await readState(h);
    const settle = Math.max(0, ...momentsOf([...s.views.filter((v) => ctx.wants(v.id)).map((v) => v.sheet), ...s.players] as never));
    return logMoments(ctx.log, settle);
  } finally {
    await h.close();
  }
});

/** The moments, each once, in time order. */
export const inOrder = (moments: readonly number[]): number[] => [...new Set(moments)].sort((a, b) => a - b);

/** The answer of a seek check on a page whose sheets play nothing by themselves: n/a, for the views it lists at load. */
export async function noMoments(ctx: GateCtx): Promise<SubjectFinding> {
  const none = Object.fromEntries((await ctx.atLoad()).views.map((v) => [v.id, "no beat of its sheet plays on its own"]));
  return { failures: [], tested: [], none, na: "no beat of the page's cue sheets plays on its own, so there is no moment to seek to (pass --seek-ms to name one)" };
}

/** What the thinning of a long log's moments left out (`logMoments`), as the gate's `untested` phrase. Empty when nothing was. */
export function thinned(ctx: GateCtx): string[] {
  if (ctx.seekMs !== null || !ctx.log) return [];
  const gaps = gapsOf(ctx.log).length;
  const left = gaps - (MAX_LOG_MOMENTS - 1);
  return left > 0 ? [`${left} of the log's ${gaps} gaps between inputs (at most ${MAX_LOG_MOMENTS} moments are sought; --seek-ms names another)`] : [];
}

/**
 * Seeks to each of `moments` in turn in two fresh pages (one has run 2 live frames, the other 6, so a seek that leaks the live run shows) and says how
 * they differ at the first that does. From the second moment on a page steps from the one before (`stepTo`), which draws the frame a seek draws.
 * With `--log`, each page loads the log first. `tested` gets the wanted views the seeked page exercised (`exercised`), not those it only lists.
 */
async function twice(ctx: GateCtx, moments: readonly number[], tested: Set<string>): Promise<string[]> {
  /** By page, then by moment. */
  const pages: Taken[][] = [];
  for (const live of [2, 6]) {
    const h = await ctx.open();
    try {
      await loadLog(h, ctx.log);
      await waitFrames(h, live);
      const taken: Taken[] = [];
      for (const [k, ms] of moments.entries()) {
        await h.stage(k === 0 ? "seek" : "stepTo", ms);
        taken.push(await take(ctx, h, ms, tested));
      }
      pages.push(taken);
    } finally {
      await h.close();
    }
  }
  const [first, second] = pages as [Taken[], Taken[]];
  for (const [k, ms] of moments.entries()) {
    const failures = differ(ms, first[k] as Taken, second[k] as Taken);
    if (failures.length > 0) return failures;
  }
  return [];
}

/** Reads what page `h` shows at the moment it was sought to. */
async function take(ctx: GateCtx, h: PageHandle, ms: number, tested: Set<string>): Promise<Taken> {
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
  for (const v of s.views) if (ctx.wants(v.id) && exercised(s, v.id)) tested.add(v.id);
  await ctx.pictures.read(h, s.views.filter((v) => ctx.wants(v.id) && pictured(v)).map((v) => v.id), "seek-twice", `after seek(${ms})`);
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
  return {
    late: s.pending.late,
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
  };
}

/** How two pages sought to `ms` differ, one line each. */
function differ(ms: number, a: Taken, b: Taken): string[] {
  const failures: string[] = [];
  // Work the pending barrier gave up on: the seek went on without it, so the moment it lands at is the wall clock's, not the page clock's.
  for (const label of new Set([...a.late, ...b.late])) failures.push(`seek-twice: seek(${ms}): pending work "${label}" never settled (Stage.pending), so the seek did not wait for it`);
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
 * cue sheets play on their own, and at the quarter points of each hand-off that runs from load (or at the one moment `--seek-ms` names). The pixels
 * are the whole drawing buffer of the stage's canvas (never a canvas of the page's own), hashed in the page (FNV-1a); the page state is the page
 * clock, each view's beat, progress, box and mode, the hand-offs, the reduced flag and the hygiene list. Each wanted view's own target is hashed too
 * (a view the cut hides leaves no trace on the canvas), and a CSS transition or animation under a bound element that still runs on its own clock after
 * the seek fails (the stage should have it on the page clock). The first moment that fails is the one named.
 */
export const check: Check = {
  name: "seek-twice",
  subject: "view",
  async run(ctx) {
    const beats = await seekMoments(ctx);
    // A film may run a minute over one beat of a second: its quarter points are looked at too. A seek replays the film from its start and a page is slow
    // to open, so they need neither: each beat has a pair of pages of its own, and the pair goes on from there to the quarter points before the next beat.
    const film = await filmMoments(ctx);
    const visits: number[][] = [];
    for (const ms of inOrder([...beats, ...film])) {
      if (beats.includes(ms) || visits.length === 0) visits.push([ms]);
      else visits.at(-1)?.push(ms);
    }
    if (visits.length === 0) return noMoments(ctx);
    const tested = new Set<string>();
    for (const moments of visits) {
      const failures = await twice(ctx, moments, tested);
      if (failures.length > 0) return { failures, tested: [...tested] };
    }
    return { failures: [], tested: [...tested], untested: thinned(ctx) };
  },
};
