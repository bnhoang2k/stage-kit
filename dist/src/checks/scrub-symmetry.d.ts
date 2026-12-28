import type { Check } from "./check.js";
/**
 * Passes when a view that steps into its second beat and is then drained back (`back`) equals a fresh run that holds at the end of its first
 * beat, within 1/255 in the view's target (read before the finishing pass, so grain does not count). For each view with two beats that play on
 * their own (`moments.ts` `scrubPlan` times the trip), the page seeks to the same page time twice. The fresh run goes first: a scene that keeps
 * state a seek does not reset (a tween of its own) would otherwise carry it into the fresh run and hide itself. The page clock is the same in both,
 * so an idle loop on `t` cannot tell them apart. The view is in the window in both (`openToSeek`), and one the scheduler does not update there is untested.
 * With no such view the check is `n/a`.
 *
 * A second beat of length 0 (a cut, as a rail of step beats has) is scrubbed too: the run cuts into it, stays two frames, cuts back, and is
 * compared once the view says it rests (`restSince`, an unbroken run of `same` or `rest` answers, `REST_FRAMES` long), not after a fixed time: a view that
 * has not rested within `REST_CAP` seconds of the cut back fails, named (`moments.ts` `tripFrom`, `restTime`). The page that finds that moment is a
 * page of its own, so the compared runs stay fresh first.
 *
 * With `--log`, the views are the ones the log reaches or opens (`GateCtx.listed`), and the trip starts at the first logged `step`
 * of the view at which its beat has landed (every beat up to it at 1, every later one at 0): both runs replay the log before that step, and the
 * scrubbed run adds the step and a back, timed as `tripFrom` times them from that beat.
 */
export declare const check: Check;
