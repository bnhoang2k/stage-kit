import * as THREE from "three";
import type { Cutout, Finish, Grade } from "../types.js";
export type FinishView = {
    cutout: Cutout;
    grade: Grade;
    finish: Finish;
};
export type FinishPass = {
    /**
     * Turns the frame target into the canvas's pixels. `fallback` skips the bloom this frame (8-bit targets, where no
     * light is above 1.0). `seed` is the stage's frame index, for the grain and the dither.
     */
    run(frame: THREE.WebGLRenderTarget, views: FinishView[], fallback: boolean, seed: number): void;
    /** How many view pyramids the bloom has built. */
    readonly bloomRuns: number;
    dispose(): void;
};
/** The finishing pass. With `float` off no bloom pyramid is made. */
export declare function createFinish(renderer: THREE.WebGLRenderer, opts: {
    float: boolean;
}): FinishPass;
