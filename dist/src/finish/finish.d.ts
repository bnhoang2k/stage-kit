import * as THREE from "three";
import type { Cutout, Finish, Grade, GrainDepth } from "../types.js";
/**
 * A view's grain by depth for the finishing pass (`SceneDef.grainDepth`): its target's resolved depth, the camera's near and far it was
 * drawn with, and the scene's distances. Null or left out: full grain.
 */
export type FinishDepth = {
    texture: THREE.Texture;
    near: number;
    far: number;
    grain: GrainDepth;
};
export type FinishView = {
    cutout: Cutout;
    grade: Grade;
    finish: Finish;
    depth?: FinishDepth | null;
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
