import type { Check, GateCtx, SubjectFinding } from "./check.js";
/** The quarter points of the hand-offs that run from load, for the seek checks. None with `--log`, whose moments stand between its inputs, nor with `--seek-ms`. */
export declare const filmMoments: (ctx: GateCtx) => Promise<number[]>;
/**
 * The moments the seek checks go to, in milliseconds: the one `--seek-ms` names, or the midpoint and end of every beat the page's cue sheets
 * (each view's and each page player's) play on their own. Empty when the sheets play nothing by themselves.
 *
 * With `--log`, the moments on the log's own clock come from `logMoments` (one in each gap between the viewer's inputs, and one after the last
 * input once the page has settled). A log with more gaps than fit is thinned, and `thinned` says so.
 */
export declare const seekMoments: (ctx: GateCtx) => Promise<number[]>;
/** The moments, each once, in time order. */
export declare const inOrder: (moments: readonly number[]) => number[];
/** The answer of a seek check on a page whose sheets play nothing by themselves: n/a, for the views it lists at load. */
export declare function noMoments(ctx: GateCtx): Promise<SubjectFinding>;
/** What the thinning of a long log's moments left out (`logMoments`), as the gate's `untested` phrase. Empty when nothing was. */
export declare function thinned(ctx: GateCtx): string[];
/**
 * Passes when `seek(ms)` gives identical pixels and identical page state in two fresh pages, at the midpoint and the end of every beat the page's
 * cue sheets play on their own, and at the quarter points of each hand-off that runs from load (or at the one moment `--seek-ms` names). The pixels
 * are the whole drawing buffer of the stage's canvas (never a canvas of the page's own), hashed in the page (FNV-1a); the page state is the page
 * clock, each view's beat, progress, box and mode, the hand-offs, the reduced flag and the hygiene list. Each wanted view's own target is hashed too
 * (a view the cut hides leaves no trace on the canvas), and a CSS transition or animation under a bound element that still runs on its own clock after
 * the seek fails (the stage should have it on the page clock). The first moment that fails is the one named.
 */
export declare const check: Check;
