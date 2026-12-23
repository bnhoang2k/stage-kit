import type * as T from "three";
import type { Fold, Paper } from "./paper.js";
import type { Skin } from "./surfaces.js";
type P3 = [number, number, number];
type Op = {
    move: number[];
    axis: [number, number];
    angle: number;
    from: number;
    to: number;
};
export type SheetForm = {
    flat: P3[];
    polys: number[][];
    ops?: Op[];
    goal?: P3[];
};
type FormName = Fold["form"];
/** The boat's own shape, on paper.ts boatForm's points: bow, stern, the keel's two ends, then for each side the gunwale's middle and, at
 * bow and stern, the inner fold's foot and the peak. A broad shallow hull with raised ends round one closed peak. */
export declare const REAL_BOAT: {
    readonly beam: 0.29;
    readonly rail: 0.2;
    readonly tip: readonly [0.36, 0.7];
    readonly keel: 0.33;
    readonly peak: 0.5;
    readonly foot: readonly [0.09, 0.27];
    readonly belly: 0.016;
};
/** How deep the keel sits under the water, in the sheet's own units: a little over a third of the hull's depth. */
export declare const REAL_DRAUGHT = 0.078;
export declare function realBoatGoal(): P3[];
/** The sheet's own light and marks, on both faces. `wet`: the water's level (world y), on, how high the damp climbs (units), damp all
 * over. `thru`: how much of a light behind the sheet comes through it. `ink`: how much the writing is strengthened. */
/** `out`: a bright opening the sheet is seen against (the culvert's end): its place, and how strong its light is. */
export type PaperU = {
    uPpOut: {
        value: T.Vector4;
    };
    uPpOutC: {
        value: T.Color;
    };
    uPpWet: {
        value: T.Vector4;
    };
    uPpK: {
        value: T.Vector4;
    };
    uPpCr: {
        value: T.Vector3;
    };
    uPpTex: {
        value: T.Texture;
    };
};
/** The shade under the sheet on the plane it lies over or near: dark where they touch, softer and fainter as it lifts. `p` a place on
 * the plane, `n` its normal, `to` toward the light (the shade falls the other way), `k` how strong. */
export type Ground = {
    p: readonly [number, number, number];
    n: readonly [number, number, number];
    to: readonly [number, number, number];
    k: number;
};
/** Builds the fine sheet. `forms`: paper.ts's three folds; the boat takes its own goal here. */
export declare function makeRealPaper(THREE: typeof T, skin: Skin, forms: Record<FormName, SheetForm>): Paper;
export {};
