import * as THREE from "three";
import type { Box, Vec3 } from "../types.js";
/**
 * What the stage tells a scene and its guests about one view's camera, read from the scene's own camera each frame.
 * Matrices are column-major (three's `elements` order), the form WebGL takes for a mat4 uniform.
 * Boxes: `boxCss` in CSS px, `boxPx` in buffer px (CSS px times `dpr`). `q` is the governor's render scale.
 */
export type ViewCamera = {
    view: Float32Array;
    projection: Float32Array;
    inverseViewProjection: Float32Array;
    /** World-space eye position. */
    eye: Vec3;
    boxPx: Box;
    boxCss: Box;
    /** Buffer px per CSS px, before `q`. */
    dpr: number;
    q: number;
};
/** What a view reads besides the camera: its box in CSS px, the buffer px per CSS px and the render scale. */
export type CameraFrame = {
    boxCss: Box;
    dpr: number;
    q: number;
};
/** The camera's matrices in doubles, before any rounding to float32. The world matrix is brought up to date through the parents first. */
export declare function cameraMatrices(camera: THREE.Camera): {
    view: THREE.Matrix4;
    projection: THREE.Matrix4;
    inverseViewProjection: THREE.Matrix4;
};
/** A `ViewCamera` to fill. Its arrays and boxes are reused by every `readCamera` that is given it. */
export declare function makeViewCamera(): ViewCamera;
/**
 * Reads `camera` into `into` (a fresh `ViewCamera` when none is given) and returns it. A scene with no camera gets identity matrices and
 * the eye at the origin. The camera's whole parent chain is brought up to date first, so a camera moved in `update`, or under a moved
 * rig, reads true before it has rendered. The product and the inverse are taken in doubles and rounded once.
 * Passing the same `into` each time allocates nothing; the values are those of the latest read.
 */
export declare function readCamera(camera: THREE.Camera | null | undefined, frame: CameraFrame, into?: ViewCamera): ViewCamera;
