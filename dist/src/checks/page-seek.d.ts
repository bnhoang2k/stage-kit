import type { Check } from "./check.js";
/** True when two element strings are the same text and their numbers are within `NUMBER_TOLERANCE` (relative above 1). */
export declare function sameContent(a: string, b: string): boolean;
/**
 * Passes when the page's content after `seek(ms)` equals its content after live play to the same page time, at the midpoint and the end of every
 * beat the cue sheets play on their own. One live page is played once, and a snapshot is taken at the first frame at or after each moment, plus
 * one at the first frame. A fresh page then seeks to each snapshot's own page time. The content is read by `SNAPSHOT_SRC`. Content that is the
 * same in every live snapshot means nothing on the page follows the clock, so the check is `n/a`.
 *
 * With `--log`, the live page first reaches what the log needs (`reach`), then plays the log through the `feed` hook, each event at its own time
 * after the loop's first frame, and the moments move by the same offset. A snapshot is taken before that frame's events are fed (a seek drops an
 * event logged at its last step). The fresh page then seeks with the live page's own log, so both runs saw the same inputs at the same times.
 *
 * It fails on the first element that differs. With `--all` (`GateCtx.all`, a diagnostic) it goes on and fails with every differing element at
 * every moment, one line each, in moment order. A stall names its page and phase (`phase`).
 */
export declare const check: Check;
