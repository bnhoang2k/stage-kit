import type * as T from "three";
import type { Pictures } from "./surfaces.js";
import { Set3 } from "./set.js";
export type Coast = {
    s: Set3;
    gap: T.Mesh;
    at(t: number, time: number): void;
    envs(r: T.WebGLRenderer): void;
};
export declare function makeCoast(THREE: typeof T, pics: Pictures): Coast;
/** The letter on the swells: lift it to the sea's surface at its place, and tip it with the water. */
export declare function onSwell(p: T.Vector3, q: T.Quaternion, time: number, k: number, THREE: typeof T): void;
