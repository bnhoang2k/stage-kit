import type * as T from "three";
import type { Pictures } from "./surfaces.js";
export type Street = {
    group: T.Group;
    portal: T.Mesh;
    update(time: number, camera: T.Camera): void;
};
export declare function makeStreet(THREE: typeof T, pics: Pictures): Street;
