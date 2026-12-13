import type { Check, GateCtx } from "./check.js";
/**
 * The moments the seek checks go to, in milliseconds: the one `--seek-ms` names, or the midpoint and end of every beat the page's cue sheets
 * (each view's and each page player's) play on their own. Empty when the sheets play nothing by themselves.
 *
 * With `--log`, the moments on the log's own clock come from `logMoments` (one in each gap between the viewer's inputs, and one after the last
 * input once the page has settled), so every logged step meets a comparison.
 */
export declare function seekMoments(ctx: GateCtx): Promise<number[]>;
/**
 * Passes when `seek(ms)` gives identical pixels and identical page state in two fresh pages, at the midpoint and the end of every beat the page's
 * cue sheets play on their own (or at the one moment `--seek-ms` names). The pixels are the whole drawing buffer of the stage's canvas (never a
 * canvas of the page's own), hashed in the page (FNV-1a); the page state is the page clock, each view's beat, progress, box and mode, the
 * hand-offs, the reduced flag and the hygiene list. Each wanted view's own target is hashed too (a view the cut hides leaves no trace on the canvas), and
 * a CSS transition or animation under a bound element that still runs on its own clock after the seek fails (the stage should have it on the page clock). The first moment that fails is the one named.
 */
export declare const check: Check;
