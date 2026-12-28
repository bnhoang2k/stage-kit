import type * as THREE from "three";
/** One view target read back whole: `data` holds RGBA per pixel, row 0 at the bottom (GL order). Values are the target's own, so a float target can hold above 1. */
export type TargetRead = {
    w: number;
    h: number;
    float: boolean;
    data: Float32Array;
};
/**
 * Reads a render target as it is before the finishing pass (no grade, grain or dither), so two reads of the same picture are equal.
 * A float target is read as floats; an 8-bit target as bytes divided by 255. Test hook only: `readPixels` stalls the GPU, so the live path never calls it.
 */
export declare function readTarget(renderer: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget, float: boolean): TargetRead;
