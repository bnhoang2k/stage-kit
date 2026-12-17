/**
 * Sets every web animation under `root` to the cue's value: paused, with `currentTime` at `k` of the animation's length.
 * Each animation's fill is forced to "both", so the end state holds. The cue's ease shapes the motion, so author the animation itself with `linear` timing. An animation that starts later
 * (a class added) is paused on the next frame. Nothing here reads wall time.
 */
export declare function writeAnimations(root: Element, k: number): void;
