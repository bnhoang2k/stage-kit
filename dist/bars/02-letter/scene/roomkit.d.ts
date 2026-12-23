import type * as T from "three";
type V = [number, number, number];
/** Units a metre in both rooms (the letter's 0.2159 m is 0.5 units). */
export declare const ROOM_UPM = 2.316;
/** A lit material whose surface is worked out from its place in metres: `body` sets `col` (linear), `rg` and `ht` (metres) from `p`, the
 * world point over `upm` less `at`, and `n`, the world normal. */
export declare function madeOf(THREE: typeof T, key: string, body: string, o?: {
    upm?: number;
    at?: V;
    side?: T.Side;
    decl?: string;
    uniforms?: Record<string, {
        value: unknown;
    }>;
    thru?: number;
}): T.MeshStandardMaterial;
export type WoodSpec = {
    /** Which way the grain runs, and which way its boards lie side by side. */
    grain: "x" | "y" | "z";
    /** A board's width (m); 0: one piece. */
    board: number;
    dark: V;
    light: V;
    /** How worn: scuffs, scratches, pale handled places (0 to 1). */
    wear: number;
    /** A worn edge: the line n.p = d (m), rubbed pale and round for about `w`. */
    edge?: {
        n: V;
        d: number;
        w: number;
    };
    /** Board ends every so many metres (a floor). */
    length?: number;
    gloss?: number;
};
/** Worn wood: quiet grain on separate boards, joints with dirt in them, pores, and the marks of use. `spots`: rings and stains on it
 * (x, z, radius, strength in metres of its own frame). */
export declare function wood(THREE: typeof T, key: string, w: WoodSpec, at?: V, spots?: readonly [number, number, number, number][]): T.MeshStandardMaterial;
/** Woven cloth of one colour with a little unevenness; `thru`: light that comes through it. `ribs` a coarser weave (m). */
export declare function cloth(THREE: typeof T, key: string, c: V, o?: {
    ribs?: number;
    thru?: number;
    side?: T.Side;
    stripe?: V;
}): T.MeshStandardMaterial;
/** Lime plaster on a room's walls, darker where the walls meet and toward the floor and ceiling (`box`: the room, units), where a lamp's bounced
 * light dies: what a baked light would hold. */
export declare function wall(THREE: typeof T, key: string, c: V, box: {
    min: V;
    max: V;
}, corner?: number): T.MeshStandardMaterial;
/** A flat-woven rug: bands and stepped diamonds in worn madder, indigo and undyed wool. Its own frame: x across, z along. */
export declare function rugMaterial(THREE: typeof T, size: readonly [number, number], at: V): T.MeshStandardMaterial;
type Mats = {
    book: (c: V) => T.Material;
    pages: T.Material;
    glaze: (c: V) => T.Material;
    brass: T.Material;
    dark: T.Material;
    glass: T.Material;
    paper: T.Material;
    tea: T.Material;
    wood: T.Material;
};
/** The small things' own materials, made once for a room. */
export declare function thingMats(THREE: typeof T): Mats;
export type Things = {
    group: T.Group;
    add(geo: T.BufferGeometry, m: T.Material, at: V, turn?: V, cast?: boolean): T.Mesh;
    /** A closed book lying down, its spine toward -x: [width, thickness, height] m. */
    book(size: V, c: V, at: V, turn: number): void;
    mug(at: V, turn: number, c: V): void;
    bottle(at: V): void;
    pen(at: V, turn: number): void;
    envelope(at: V, turn: number, size?: readonly [number, number]): void;
    pot(at: V, c: V): void;
    frame(at: V, turn: number): void;
};
/** A place for small things: metres, on a surface at y 0. */
export declare function things(THREE: typeof T, scale?: number): Things;
/** A hanging curtain, folds down its length: `w` wide, `h` high, gathered to `folds`; its top at y 0, x from 0 to w. A fixed seed. */
export declare function curtainGeometry(THREE: typeof T, w: number, h: number, folds: number, seed: number, deep?: number): T.BufferGeometry;
/** A plain wooden kitchen chair, metres, its seat's middle over the origin, facing +z. */
export declare function chair(THREE: typeof T, m: {
    x: T.Material;
    y: T.Material;
    z: T.Material;
}): T.Group;
export {};
