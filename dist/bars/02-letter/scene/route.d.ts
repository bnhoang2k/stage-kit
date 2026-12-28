import type { Fold } from "./paper.js";
export type V = [number, number, number];
/** A smooth curve through keys `[t, ...values]`. The slope at a key is the finite difference of its neighbours; it is 0 at the ends and where a key repeats a neighbour (a hold). */
export declare function curve(keys: number[][], t: number): number[];
export declare const LANE_X = -2.6;
export declare const WATER_Y = -8.9;
export declare const STREET_Y = -8.95;
export declare const END_Z = -34;
export declare const PIPE_R = 0.55;
/** The pipe's middle line, from the arch in the wall to its outlet in the stream bank. */
export declare const PIPE: V[];
export declare const MOUTH: V;
/** The lane's plan across x (street.ts lays its slabs from these; the lane floor's shader, coded.ts LANE, reads the same): the setts from
 * ROAD to the gutter, the gutter's two edges, the pavement from the gutter to the landing house's wall (KERB) and on to HOUSE_BACK, where
 * the lane houses past the landing house stand back. LANE_NEAR_Z: where the lane starts, toward the town's middle. */
export declare const LANE_PLAN: {
    readonly road: -4.45;
    readonly gutter: readonly [number, number];
    readonly kerb: -1.9;
    readonly houseBack: -1.5;
    readonly nearZ: -15;
};
/** The end wall's coping: its foot, over the culvert's middle (the wall's face runs up to MOUTH y + 1.0). */
export declare const COPE_Y: number;
export declare const SEA_Y = -10.6;
export declare const SILL = -10.25;
export declare const DOOR: {
    x: number;
    z: number;
    w: number;
    h: number;
    gap: number;
};
export declare const HOUSE: {
    x0: number;
    x1: number;
    z0: number;
    z1: number;
    eaves: number;
};
export declare const DESK: {
    x: number;
    z: number;
    top: number;
};
export declare const OUTLET: V;
/** How much daylight reaches a point in the pipe: 1 at either end, nearly 0 deep inside. The pipe's surface uses the same rule (coded.ts `pipe`). */
export declare function pipeLight(p: V): number;
/** The letter is on the open sea (it rides the swells) between these times. */
export declare const AT_SEA: [number, number];
export declare const SLIDE = 14.4;
export declare const LATE_CAM = 13.4;
export declare function lateCamera(t: number): {
    eye: V;
    look: V;
};
/** `real`: the realistic look's letter, whose cameras are near enough to watch it fold: it takes its time. */
export declare function lateLetter(t: number, real?: boolean): {
    p: V;
    r: V;
    fold: Fold;
    light: number;
};
