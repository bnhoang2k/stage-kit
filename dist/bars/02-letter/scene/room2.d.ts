import type * as T from "three";
import type { Pictures } from "./surfaces.js";
import { Set3 } from "./set.js";
export type Kit = {
    Rounded?: new (w: number, h: number, d: number, segments: number, radius: number) => T.BufferGeometry;
};
/** real: `?look=real`: the same desk and lamp in a room someone lives in (dress). */
export declare function makeRoom2(THREE: typeof T, pics: Pictures, kit: Kit, real?: boolean): {
    s: Set3;
    at(t: number): void;
};
