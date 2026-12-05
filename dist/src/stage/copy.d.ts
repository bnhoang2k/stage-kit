import * as THREE from "three";
/**
 * Copies `texture` into `out` with no hand-off between. The gate's `endpoint-identity` uses it as the reference picture of one side alone. It
 * is independent of the hand-off's own render. With no texture (a page side) it draws nothing, so `out` stays clear.
 */
export declare function drawCopy(renderer: THREE.WebGLRenderer, texture: THREE.Texture | null, out: THREE.WebGLRenderTarget): void;
