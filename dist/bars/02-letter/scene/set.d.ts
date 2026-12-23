import type * as T from "three";
import { type Fold, type Paper } from "./paper.js";
import type { Skin } from "./surfaces.js";
/** The take's vertical field of view, in degrees (every place's camera). */
export declare const FOV = 38;
export type Pose = {
    p: T.Vector3;
    q: T.Quaternion;
    s: number;
};
type V = [number, number, number];
export declare class Set3 {
    scene: T.Scene;
    camera: T.PerspectiveCamera;
    letter: Paper;
    /** `?look=real`: the letter is paper-sized out of doors and the camera flies close to it (take.ts realScale). */
    real: boolean;
    readonly THREE: typeof T;
    constructor(THREE: typeof T, bg: number, hemi: [number, number, number], sun?: {
        at: V;
        color: number;
        i: number;
    }, skin?: Skin, real?: boolean);
    mat(hex: number, glow?: number): T.MeshStandardMaterial;
    mesh(geo: T.BufferGeometry, m: T.Material | number, at: V, rot?: V): T.Mesh;
    box(size: V, at: V, m?: T.Material | number, rot?: V): T.Mesh;
    flat(hex: number): T.MeshBasicMaterial;
    look(eye: V, at: V): void;
    world(p: V, r: V, s: number): Pose;
    /** A pose given in the camera's own space: the same numbers put the letter at the same place in two pictures. */
    seen(p: V, r: V, s: number): Pose;
    mixPose(a: Pose, b: Pose, k: number): Pose;
    put(p: Pose, fold: Fold): void;
    water(size: number, hex: number, amp: number, len: number, speed: number, glow?: number): (t: number) => void;
}
export {};
