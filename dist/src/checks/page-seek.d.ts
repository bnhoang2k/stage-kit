import type { Check } from "./check.js";
/**
 * True when a seek to page time `t` (seconds) would drop an input of `log` that live play has already heard at `t`: it is later than the start of the
 * seek's last step (`seekPlan`, src/stage/seek.ts). Live play can hear one there: the clock can stand between two whole steps when the gate's hold
 * starts, and a page's own input made then (work that lands while the clock is held) is logged between them. The two runs then saw different inputs, so
 * live play's content at `t` is no answer to compare with; the next frame's is. Text of a function, since it runs in the page.
 */
export declare const UNFED_SRC = "(t, log) => {\n  const STEP = 1 / 60, EPS = 1e-9;\n  const whole = Math.floor(t / STEP + EPS);\n  const start = Math.max(0, t - whole * STEP > EPS ? whole * STEP : (whole - 1) * STEP);\n  return log.some((e) => e.t > start + EPS);\n}";
/** True when two element strings are the same text and their numbers are within `NUMBER_TOLERANCE` (relative above 1). */
export declare function sameContent(a: string, b: string): boolean;
/**
 * Passes when the page's content after `seek(ms)` equals its content after live play to the same page time, at the midpoint and the end of every
 * beat the cue sheets play on their own. One live page is played once, and a snapshot is taken at the first frame at or after each moment, plus
 * one at the first frame; a frame whose last inputs a seek would drop is passed over for the next (`UNFED_SRC`). A fresh page then seeks to each snapshot's own page time. The content is read by `SNAPSHOT_SRC`. Content that is the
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
