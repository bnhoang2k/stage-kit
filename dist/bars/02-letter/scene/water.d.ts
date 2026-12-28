/** How far the boat's keel sits under the water (it rides low, wet through). The water's level in the pipe is the keel's path plus this. */
export declare const SINK = 0.03;
/** Where the water's level leaves the lane's WATER_Y (the culvert's mouth) and where it has come down to SEA_Y (past the outlet). */
export declare const LEVEL_Z: readonly [number, number];
/** The water's level on the route's middle line at z: the lane's WATER_Y, down the pipe with the boat's keel (so it rides in it), and
 * out of the outlet down to SEA_Y. Never above WATER_Y, so the lane's water does not step at the mouth. */
export declare function waterLevel(z: number): number;
/** The height of the pipe's middle line at z (between its mouth and its outlet). */
export declare function pipeMiddle(z: number): number;
/** The water's half width at z inside the pipe: the chord of the tube's section at the water's level. */
export declare function pipeChord(z: number): number;
/** aqLevel(z): the water's level; aqMid(z): the pipe's middle line. The pipe's wall and the water both read them. */
export declare const LEVEL_GLSL: string;
/** Where the letter touches the water at road time t: x, keel height, z, its heading (yaw), its pitch, how far it is a boat (0 the flat
 * sheet, 1 the boat), and how far it is on the water at all (0 in the air or on the doorstep). */
export type OnWater = {
    x: number;
    y: number;
    z: number;
    yaw: number;
    pitch: number;
    boat: number;
    on: number;
};
export declare function boatOnWater(t: number, real?: boolean): OnWater;
/** The lane's water and the pipe's as one strip: the gutter's width in the lane, the chord of the pipe inside it, its level from
 * waterLevel. [x, y, z] rows across, near to far; `across` points a row, `rows` rows. */
export declare function townWaterStrip(gutter: readonly [number, number], nearZ: number): {
    pos: Float32Array;
    across: number;
    rows: number;
};
/** The brook's water: from the outlet past the sea's edge (z -74, where the sea's own grid starts), 5.4 wide. Its level is SEA_Y but
 * for the tongue of water out of the pipe (brookLift). It lies flat as far as the boat is at 30 s (z -71.3), then takes on the sea's
 * swell (`sea`: none at sea[0], all of it at sea[1]); with all of it, it runs out over the sea and fades (`fade`: opaque at fade[0],
 * gone at fade[1]), so where it fades the sea under it has the same swell and no seam shows. With the swell it stands `over` above
 * the sea (coded.ts aqOver), whose coarser grid would otherwise poke through it. The swell must not begin at z -62,
 * over the flat brook's bed: a piece of the sea laid there under it would show its crests through the flat water (the 28 s wedge). */
export declare const BROOK: {
    readonly x0: number;
    readonly x1: number;
    readonly z0: number;
    readonly z1: -77.2;
    readonly sea: readonly [-71.5, -74];
    readonly fade: readonly [-74.2, -77];
    readonly over: 0.04;
};
/** How much of the sea's swell the brook carries at z (0 to 1): the shader's aqSwellW. */
export declare function brookSwell(z: number): number;
/** How far the boat rides the sea's swell at road time t, at z: as much as the water under it carries (brookSwell), and all of it once
 * it is out at sea (AT_SEA), until it comes ashore. The letter (take.ts onSwell) and the water's rise round it (aimWater) share it. */
export declare function boatSwell(t: number, z: number): number;
/** How far the water out of the outlet stands over SEA_Y at (x, z): it falls with the boat and fans out. */
export declare function brookLift(x: number, z: number): number;
export declare function brookStrip(): {
    pos: Float32Array;
    across: number;
    rows: number;
};
/** The letter's half width and half length on the water in the take: [flat x, flat z, boat x, boat z] (coded.ts aqFrame). */
export declare const BOAT_FOOT: readonly [number, number, number, number];
/** The same for the real letter at full size (`?look=real`): its boat is narrow and short at the waterline (realpaper.ts REAL_BOAT). */
export declare const REAL_FOOT: readonly [number, number, number, number];
/**
 * `?look=real`: the letter on the water. The take lifts the water to the letter (aqHump); a letter a third of the size cannot carry that,
 * so here the letter comes down to the water: its keel `draught` under the water's own level when it is a boat, a hair over it when it lies flat. Gives the keel's height, the water's rest
 * level there (no swell: the coast adds it to both) and how far it is afloat (0 in the air or on the doorstep). `k`: the letter's
 * size (take.ts realScale); (x, y, z): where the take has it at road time t.
 */
export declare function realAfloat(t: number, x: number, y: number, z: number, k: number): {
    y: number;
    level: number;
    on: number;
    draught: number;
};
/** The real letter's footprint into a water surface's uniforms (coded.ts uBoatF, uBoatS), at size k. */
export declare function aimReal(u: {
    uBoatF: {
        value: Vec4Like;
    };
    uBoatS: {
        value: {
            set(x: number, y: number, z: number): unknown;
        };
    };
}, k: number): void;
type Vec4Like = {
    set(x: number, y: number, z: number, w: number): unknown;
};
/** The letter into a water surface's uniforms (coded.ts aqHump, aqWake) at road time t: uBoat x, keel y, z, on the water; uBoatR its
 * heading, pitch, how far it is a boat, and its speed over the water (units a second). `lift`: how far the swell lifts it now (the
 * coast: seaHeight times boatSwell), so the water's rise round it follows it up and down. */
export declare function aimWater(u: {
    uBoat: {
        value: Vec4Like;
    };
    uBoatR: {
        value: Vec4Like;
    };
}, t: number, lift?: number, real?: boolean): void;
/** Two triangles a cell for a grid of `rows` rows of `across` points, row after row, facing up when rows run toward -z and points toward +x. */
export declare function gridIndex(across: number, rows: number): number[];
export {};
