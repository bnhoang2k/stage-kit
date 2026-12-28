import type { Check } from "./check.js";
/**
 * Passes when the subject of every lens (`createLens`) is sharp at each moment of `walkMoments`: the end of each beat the sheet plays on its
 * own, and the quarter points of each hand-off of the view. It judges what the lens reports of its own values, not pixels, so it covers focus at
 * the subject's centre only: not motion blur, nor the near and far ends of a large subject. A subject out of the frame is skipped, and a view judged
 * at no moment is printed as untested, as is each moment at which the view was not drawn. A shot with `soft: true` is blurred on purpose: it
 * passes, with a warning. A lens reports nothing where it draws no effects, so a page with no lens, or a device with no float targets, is `n/a`.
 */
export declare const check: Check;
