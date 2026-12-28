import type { Check } from "./check.js";
/**
 * Passes when a reversed hand-off at its own progress p equals the forward one at 1 - p, at 0.3 and 0.7, within 1/255 in the view's target. The
 * hand-offs are the ones `endpoint-identity` tests, each on the same page.
 * When the forward pictures at 0.3 and 0.7 are equal a missing mirror could not be told: it warns, and the hand-off is untested.
 */
export declare const check: Check;
