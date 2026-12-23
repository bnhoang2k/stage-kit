import type { Check } from "./check.js";
/**
 * Passes when a reversed hand-off at its own progress p equals the forward one at 1 - p, at 0.3 and 0.7, within 1/255 in the view's target.
 * It warns when the forward pictures at 0.3 and 0.7 are equal, since a missing mirror could not then be told.
 */
export declare const check: Check;
