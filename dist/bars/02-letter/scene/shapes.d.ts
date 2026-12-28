import type * as T from "three";
type V = [number, number, number];
export type Part = {
    geo: T.BufferGeometry;
    slot: number;
};
/** Joins parts into one geometry with a group per slot, so one instanced draw holds a whole house. */
export declare function join(THREE: typeof T, parts: Part[], slots: number): T.BufferGeometry;
export declare const at: (THREE: typeof T, g: T.BufferGeometry, p: V, r?: V) => T.BufferGeometry;
/** A pitched roof, ridge along z, over walls `half` either side of x 0, rising `rise`: two slates boards and the two gable ends. */
export declare function gable(THREE: typeof T, half: number, rise: number, depth: number, over: number, thick: number): {
    slate: T.BufferGeometry[];
    wall: T.BufferGeometry[];
};
export declare function chimney(THREE: typeof T, size: V, base: V): {
    wall: T.BufferGeometry[];
    clay: T.BufferGeometry[];
};
export {};
