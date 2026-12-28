import type { Check } from "./check.js";
/**
 * Passes when every hand-off the page shows equals side A alone at p = 0 and side B alone at p = 1, within 1/255 in the view's target. The reference
 * for "alone" is the side copied through by the stage (`handoffStill` with `solo`), not the hand-off's own render, so a hand-off cannot be its
 * own reference. The hand-offs are those at load and on the walk, and with `--log` those its inputs make; one whose view is not drawn is untested. A
 * page side draws nothing, so its reference is clear. The target is read before the finishing pass, so grain and dither do not count.
 */
export declare const check: Check;
