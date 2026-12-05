import type { Cutout } from "../types.js";
/**
 * Reads what the stage needs from a placeholder: its box, opacity, radius and clip.
 * Returns null when the element is detached. Call it every frame, after page writes.
 */
export declare function readCutout(el: Element): Cutout | null;
