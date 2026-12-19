import type * as T from "three";
import type { Pictures } from "./surfaces.js";
import { Set3 } from "./set.js";
export type Kit = {
    Rounded?: new (w: number, h: number, d: number, segments: number, radius: number) => T.BufferGeometry;
};
export declare function makeRoom2(THREE: typeof T, pics: Pictures, kit: Kit): {
    s: Set3;
    at(t: number): void;
};
