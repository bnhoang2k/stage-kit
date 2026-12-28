import * as THREE from "three";
import type { Shot } from "./types.js";
/** The subject's distance along the camera's axis: less than 0 behind it. */
export declare function subjectDistance(camera: THREE.PerspectiveCamera, subject: THREE.Object3D): number;
/** The distance along the camera's axis that is sharp: at least 0.05 to what the shot focuses on, times its `offset`. */
export declare function focusDistance(shot: Shot): number;
/** The blur disc's radius at distance `z`, as a share of the frame's height. The shader's own formula (`MOVE` in shaders.ts), before its cap. */
export declare function blurRadius(aperture: number, focus: number, z: number): number;
/** The subject's centre is in the camera's frame, and neither it nor a parent is hidden. */
export declare function subjectInFrame(camera: THREE.PerspectiveCamera, subject: THREE.Object3D): boolean;
/**
 * The box round every visible mesh of the subject, in the subject's own frame, with a little room: a point in it moves with the subject. A mesh
 * counts where it stands inside the subject; one whose geometry has no `position` is left out. With nothing to see, a box no point is in.
 */
export declare function subjectBox(subject: THREE.Object3D, into: THREE.Box3): THREE.Box3;
