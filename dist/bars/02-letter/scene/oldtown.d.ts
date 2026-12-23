import type * as T from "three";
import { type HouseAt, type LaneFace } from "./houses.js";
import { type Box2 } from "./townplan.js";
type V = [number, number, number];
type C3 = readonly [number, number, number];
/** A number in [0, 1) from three whole numbers (an integer mix, the same on every machine). */
export declare function pick(i: number, j: number, k?: number): number;
export declare const mix: (a: number, b: number, k: number) => number;
export declare const lin: (hex: number) => C3;
/** How far the ground stands over the lane's level at a place. The lane and the houses along it stand on the flat; away from it the town
 * climbs: up both sides of the valley, toward the first room's window, and behind the culvert's end. */
export declare function hillAt(x: number, z: number): number;
export declare const ROOFS: readonly ["gable", "street gable", "hipped", "half-hip", "mansard", "parapet"];
export type RoofKind = (typeof ROOFS)[number];
export declare const WALLS: readonly ["brick", "ashlar", "rubble", "limewash", "render", "boards"];
export type WallKind = (typeof WALLS)[number];
/** Two over two, six over six, casements under a transom, a low cottage light, plate-glass sashes, a tall cross window. */
export declare const WINDOWS: readonly ["sash 2/2", "sash 6/6", "casement", "cottage", "sash 1/1", "cross"];
export type WindowKind = (typeof WINDOWS)[number];
export declare const COVERS: readonly ["slate", "pantile", "plain tile", "lead"];
export type Cover = (typeof COVERS)[number];
/** A chimney stack in the world: its middle, half sizes, foot and top (its cap's underside), its lean, and each pot [across, height, radius]. */
export type UnitStack = {
    x: number;
    z: number;
    hx: number;
    hz: number;
    y0: number;
    y1: number;
    lean: [number, number];
    pots: [number, number, number][];
    alongZ: boolean;
    wall: WallKind;
    color: C3;
};
export type Unit = {
    i: number;
    k: number;
    x0: number;
    x1: number;
    z0: number;
    z1: number;
    /** The street it stands on (world y), its storeys and one storey's height, and its walls' top. */
    ground: number;
    floors: number;
    storey: number;
    eaves: number;
    roof: {
        kind: RoofKind;
        axis: "x" | "z";
        rise: number;
        off: number;
        sag: number;
        cover: Cover;
        color: C3;
        over: number;
    };
    wall: {
        kind: WallKind;
        color: C3;
        band: number;
        bandColor: C3;
    };
    win: {
        kind: WindowKind;
        w: number;
        h: number;
        cols: number;
        paint: C3;
        surround: 0 | 1 | 2;
        arch: number;
        shutters: C3 | null;
    };
    stacks: UnitStack[];
    /** A lower part built on to one side (x), its width and its walls' top. */
    annex: {
        side: 1 | -1;
        w: number;
        eaves: number;
        cover: Cover;
    } | null;
    dormers: number;
    /** Its party walls: how high the next house stands against each end (its ridge's height), or null for an open end. */
    next: [number | null, number | null];
    lane: boolean;
    /** Turned about y round its middle (townplan.ts): the box, the stacks and the rest are in its own frame. None: it stands square. */
    turn?: number;
    /** How much of the detail is built: 2 near the letter's road, 1 beyond, 0 far off. */
    detail: 0 | 1 | 2;
    seed: number;
};
export declare const LEAD: C3;
/** The landing house as one more unit, so its walls are built as every other house's are. Its roof is its own (landingSlates). */
export declare function landingUnit(): Unit;
/** Whether two houses side by side could be told apart at a glance: never the same height, roof, wall or window. */
export declare function alike(a: Unit, b: Unit): boolean;
/** How high a house stands (its ridge). */
export declare const ridgeOf: (u: Unit) => number;
/** A place of a house's own frame in the world. */
export declare function placeOf(u: Unit, x: number, z: number): [number, number];
/**
 * Regrows the take's layout as the old town: the cells along the lane get their houses (`units`), and their box and top become theirs. Every
 * other standing cell gets the houses of the plan's streets (townplan.ts) that stand on its ground, which may be none. The
 * lane's houses keep their place, footprint, type and bays, since the kit fronts and the lane's props stand on them.
 */
export declare function growTown(houses: HouseAt[]): void;
/** The town past the old grid's edges, so no street ends in a field: the plan's houses that no cell holds (growTown grew them). */
export declare const outskirts: () => Unit[];
/** What stands on the plan's streets apart from its plots: the lane's kept houses, each its own box, and the landing house. */
export declare function townFeet(houses: readonly HouseAt[]): Box2[];
/** The town's houses down each column, near to far. */
export declare function columns(houses: readonly HouseAt[]): Unit[][];
/** The fabric's parts (aP.y), read by its shader. */
export declare const PART: {
    readonly wall: 0;
    readonly stone: 1;
    readonly paint: 2;
    readonly stack: 3;
    readonly clay: 4;
    readonly iron: 5;
    readonly leaf: 6;
    readonly lead: 7;
    readonly reveal: 8;
};
/** What the panes' shader draws in an opening beside the six window kinds. */
export declare const PANE: {
    readonly door: 6;
    readonly pend: 7;
    readonly attic: 8;
    readonly clock: 9;
};
/** A growing mesh: flat arrays, every vertex with its own face place (aF), its piece (aP) and two colours (aC, aD). */
export declare class Mesh {
    pos: number[];
    nor: number[];
    f: number[];
    p: number[];
    c: number[];
    d: number[];
    idx: number[];
    /** A flat polygon (its corners in order, seen from its front), its face places, one piece and colours. `s`: a share per corner (aD's alpha). */
    poly(pts: readonly V[], n: V, f: readonly (readonly number[])[], p: readonly number[], c: C3, d?: C3, s?: readonly number[], c4?: number): void;
    /** A flat piece wound to face `face` but lit as if it faced `n`. */
    leafy(pts: readonly V[], face: V, n: V, p: readonly number[], c: C3): void;
    /** Turns every vertex from `from` on about an upright line at (cx, cz). */
    turn(from: number, a: number, cx: number, cz: number): void;
    geometry(THREE: typeof T): T.BufferGeometry;
}
export type Out = {
    fabric: Mesh;
    roof: Mesh;
    pane: Mesh;
};
export declare const add: (a: V, b: V, k?: number) => V;
export declare const unit: (a: V) => V;
/** A wall's plane: its foot's left end seen from outside, the way along it, the way out of it. A point (u, y, d) is u along, y up, d out. */
export type Face = {
    o: V;
    t: V;
    n: V;
    W: number;
};
export declare const on: (f: Face, u: number, y: number, d?: number) => V;
/** The four faces of a box: 0 +x, 1 -x, 2 +z, 3 -z. */
export declare function faceOf(x0: number, x1: number, z0: number, z1: number, k: number): Face;
/** A box standing out of a face from (u0, y0) to (u1, y1), d0 to d1 out: its front, top, foot and ends (its back is in the wall). */
export declare function boss(m: Mesh, f: Face, u0: number, u1: number, y0: number, y1: number, d0: number, d1: number, p: number[], c: C3, under?: boolean, d?: C3): void;
/** An opening in a wall: [u, u] across, [y, y] up, what fills it, how far its head arches (of its half width), how deep it is set. */
export type Hole = {
    u0: number;
    u1: number;
    y0: number;
    y1: number;
    arch: number;
    deep: number;
    fill: number | "blocked";
    door?: boolean;
    paint?: C3;
    plain?: boolean;
};
/** The wall of a face from y0 to y1 with its openings cut through it, their reveals, panes, sills and heads. */
export declare function wallFace(o: Out, u: Unit, f: Face, y0: number, y1: number, holes: Hole[], party: number): void;
/** What fills an opening `d` out of the wall (behind it when negative), and the stone or wood round it. */
export declare function fillHole(o: Out, u: Unit, f: Face, h: Hole, d: number, stone: C3): void;
/** A roof's slope: a flat quad or triangle, its corners' places on the slope [along the eave, up from the eave], cut into strips that sag. */
export declare function slope(o: Out, u: Unit, pts: V[], cover: Cover, color: C3, sagAt: (p: V) => number, strips: number, seed?: number): void;
/** A house's roof over the box [x0, x1] by [z0, z1] at height y: its slopes, its edges, its ridge, and the gables under it. */
export declare function roofOf(o: Out, u: Unit, box: [number, number, number, number], y: number, holes: Hole[] | null): void;
/** Turns a roof polygon so that it faces up, its first edge kept as its lowest. */
export declare function wind(q: V[]): V[];
/** A tube of four sides with round normals along a line of points, `r` its radius (a downpipe, a gutter's bracket). */
export declare function tube(m: Mesh, pts: V[], r: number, c: C3, seed: number, part?: number): void;
/** One whole house into the meshes, turned to its street. `lane`: its street face, when it stands on the lane. */
export declare function house(o: Out, u: Unit, lane: LaneFace | null): void;
/** The old town's meshes by band, each surface its own geometry. `apart`: the houses drawn by themselves (the kit lane's). */
export type TownBand = {
    fabric: T.BufferGeometry;
    roof: T.BufferGeometry;
    pane: T.BufferGeometry;
};
export type TownGeometry = {
    bands: TownBand[];
    apart: Map<number, TownBand>;
    landing: TownBand;
    ground: T.BufferGeometry;
    map: Uint8Array<ArrayBuffer>;
    tris: number;
};
/** Builds the town, once for both of its hours: the night's and the dawn's towns are the same houses (their layouts are equal). */
export declare function buildTown(THREE: typeof T, houses: readonly HouseAt[], apart: readonly number[]): TownGeometry;
/** A slate's gauge (the part you see) and width on the landing roof, units: about 0.16 by 0.2 m. */
export declare const SLATE: {
    readonly gauge: 0.035;
    readonly w: 0.042;
    readonly thick: 0.0038;
};
/** Where the letter lies on the landing roof and slides off it (route.ts LETTER), z. */
export declare const LANDING_WAY = -27.45;
export {};
