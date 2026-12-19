import type * as T from "three";
import { type HouseAt } from "./houses.js";
import type { Pictures } from "./surfaces.js";
type V = [number, number, number];
/** A hash of a house index and a salt, 0 to 1 (integer arithmetic, the same on every machine). */
export declare function propHash(i: number, salt: number): number;
/** The ground's top under the closes (take.ts: the ground's boxes stand 0.1 tall at -9). */
export declare const YARD_Y = -8.95;
/** The gutter's water channel with its margin: nothing of a prop stands over it. */
export declare const GUTTER_KEEP: readonly [number, number];
/** A bin, local units: its width (across its front), its depth (front to back) and its height to the lid's top. */
export declare const BIN: {
    readonly w: 0.116;
    readonly d: 0.148;
    readonly h: 0.21;
};
export declare const BOX: {
    readonly w: 0.12;
    readonly d: 0.08;
    readonly h: 0.07;
};
/** The band round the gutter that weeds, leaves and litter keep out of: x, along the lane and at the end wall's foot. Inside it a card
 * on the setts or the pavement would come nearer the camera than the houses do at that moment (round1c/m6/tools/cardmargin.mjs): the
 * camera runs 0.25 over the water from 18 s and passes into the pipe at 22.3 s, when house 137's bounds, 0.888 away, are nearest. Along
 * the lane the band stops short of 125's wall foot: there 125's own bounds are already as near. */
export declare const CAM_KEEP: {
    readonly lane: readonly [-3.45, -2];
    readonly head: readonly [-3.58, -1.7];
};
/** The bag's scale (its model is in metres; the town's 1 unit is about 5 m). */
export declare const BAG_SCALE = 0.15;
/** The lanterns' scale on their drawn size: 1.2 makes the glass box 0.38 m tall and the bracket 0.6 m out from the wall. */
export declare const LAMP_SCALE = 1.2;
/** A footprint on the floor for its contact darkening (coded.ts PROP_FLOOR): middle x, z and half extents. */
export type PropFoot = [number, number, number, number];
/** What the lane's floor paints: a manhole [x, z, radius], a gully grate and two utility covers [x, z, half x, half z]. */
export type PropDecals = {
    manhole: V;
    gully: [number, number, number, number];
    covers: [number, number, number, number][];
};
export type BinAt = {
    k: string;
    at: V;
    turn: number;
    body: number;
    lid: number;
    num: number;
};
export type BoxAt = {
    k: string;
    at: V;
    turn: number;
    col: number;
};
export type LampAt = {
    k: string;
    at: V;
    out: number;
};
export type BagAt = {
    at: V;
    turn: number;
    tip: number;
    squash: number;
};
/** A weed tuft: its foot, its atlas cell, its height, its turn and its tint. */
export type TuftAt = {
    at: V;
    cell: string;
    h: number;
    turn: number;
    tint: V;
};
/** A card lying on the ground (a fallen leaf, a scrap of litter): its middle, its atlas cell, its size and its turn. */
export type ScatterAt = {
    at: V;
    cell: string;
    s: number;
    turn: number;
    tint: V;
};
export type PropPlan = {
    bins: BinAt[];
    boxes: BoxAt[];
    lamps: LampAt[];
    bags: BagAt[];
    shoes: {
        at: V;
        out: number;
    }[];
    scraper: {
        at: V;
        out: number;
    };
    /** The street's name plate; null where something else carries it (the kit proof's lane end, kitlane.ts). */
    plate: {
        at: V;
        out: number;
    } | null;
    number: {
        at: V;
        out: number;
        num: number;
    };
    tufts: TuftAt[];
    scatter: ScatterAt[];
    decals: PropDecals;
    feet: PropFoot[];
};
/** The atlas's cells (bars/02-letter/props/weeds_atlas.webp, its sidecar): u0, v0, du, dv. T: tall tufts, S: short ones, F: fallen
 * leaves, P: litter. Each tuft's foot is at its cell's bottom middle; the tufts' cells are cut to the plant (3 px over its top, 2 px each
 * side of its widest leaf, kept centred on the foot), so a tuft's height is the plant's. */
export declare const ATLAS: Record<string, readonly [number, number, number, number]>;
/** The plate picture (bars/02-letter/props/plate.webp): the name plate, a white patch for plain pieces, and four painted numbers. */
export declare const PLATE_UV: {
    readonly name: readonly [0, 0.5, 1, 0.5];
    readonly white: readonly [0.0625, 0.25];
    readonly nums: Record<number, number>;
    readonly num: (k: number) => [number, number, number, number];
};
/** Where every prop stands: from the lane's faces (houses.ts laneFaces) and a hash of each house's index. */
export declare function propPlan(THREE: typeof T, houses: readonly HouseAt[]): PropPlan;
/** The trashbag (bars/02-letter/props/trashbag.glb), as loaded. */
export type PropAssets = {
    bag: T.BufferGeometry;
    bagMaps: {
        map: T.Texture | null;
        normalMap: T.Texture | null;
    };
};
export type Props = {
    group: T.Group;
    meshes: Record<"bins" | "lamps" | "bags" | "plates" | "cards", T.Mesh>;
    plan: PropPlan;
};
/** Every lane prop, one mesh per surface (pics: Bin, Lantern, BinBag, Plate, Weeds): bins, lanterns and bags cast into the dawn's sun
 * shadow; the rest do not. */
export declare function makeProps(THREE: typeof T, plan: PropPlan, pics: Pictures, assets: PropAssets): Props;
/** The end wall's coping top and the street's levels, for tests. */
export declare const PROP_LEVELS: {
    readonly sett: number;
    readonly pave: number;
    readonly yard: -8.95;
    readonly cope: number;
    readonly copeFoot: number;
};
/** A ribbon: a polyline (world points), its real width (world units) and its colour (sRGB). Wires sag through 32 segments. */
export type Rod = {
    pts: V[];
    w: number;
    col: number;
    low?: boolean;
};
/** The wires in the lane (the telephone wires across it and the washing lines in the close): all that can be seen of the roof props
 * once the camera is down in the lane, below the end wall's top. */
export declare const inLane: (k: string) => boolean;
/** A stack in the world: its house (-1: the landing house's chimney), its middle at its top (the cap's underside), its half extents
 * across x and z, its cap's top and its pots (each pot's top middle, its top radius and its height). */
export type StackAt = {
    i: number;
    k: number;
    mid: V;
    half: [number, number];
    capTop: number;
    pots: {
        at: V;
        r: number;
        h: number;
    }[];
};
export type AerialAt = {
    k: string;
    stack: StackAt;
    corner: [number, number];
    foot: number;
    top: number;
    aim: V;
    vertical: boolean;
    n: number;
    boom: number;
    band3: boolean;
};
export type DishAt = {
    k: string;
    i: number;
    at: V;
    out: V;
};
export type CowlAt = {
    at: V;
    r: number;
    kind: 0 | 1;
};
/** A wire between two anchors (each on a wall or a stack's face), its sag at its middle, width and colour; `wall` the anchors' outward
 * normals (a bracket stands out of each). */
export type WireAt = {
    k: string;
    a: V;
    b: V;
    sag: number;
    w: number;
    col: number;
    out: [V, V];
};
export type ClothAt = {
    line: number;
    u0: number;
    u1: number;
    h: number;
    col: number;
    fold: number;
};
export type RoofPlan = {
    stacks: StackAt[];
    aerials: AerialAt[];
    dishes: DishAt[];
    cowls: CowlAt[];
    wires: WireAt[];
    lines: WireAt[];
    cloths: ClothAt[];
};
/** Where the town's aerials point (its transmitter, across the firth) and where its dishes face (the satellite, low in the south-east of
 * the town's frame): one way each, a few degrees' scatter, as in any street. */
export declare const AIM: {
    readonly aerial: V;
    readonly dish: V;
};
/** How much of the town carries roof props: rows 6 to 17 of the old grid (z about -21 to -49, the roofs seen from 9 to 16 s). */
export declare const ROOF_ROWS: readonly [6, 17];
/** About one house in three carries an aerial; one pot in eight a cowl. AERIAL_SALT is the hash's salt for the aerials: of the salts
 * tried, the one whose third falls evenly over the stacks in frame within 18 of the camera at 9.5, 10, 11, 12 and 13 s (0.31 to 0.35 of
 * them at each), so the near skyline never goes bare or crowded. */
export declare const AERIAL_SHARE = 0.33;
export declare const AERIAL_SALT = 206;
export declare const COWL_SHARE = 0.125;
/** A wire's segments. */
export declare const WIRE_SEGS = 32;
/** Every standing house's stacks in the world (houses.ts STACKS through its matrix), and the landing house's chimney. */
export declare function stacksOf(THREE: typeof T, houses: readonly HouseAt[]): StackAt[];
/** Where everything above the street stands: from the town's layout (its stacks, its walls) and a hash of each house's index. */
export declare function roofPlan(THREE: typeof T, houses: readonly HouseAt[]): RoofPlan;
/** A wire's points: a catenary (cosh) from a to b, `sag` below the chord at its middle, WIRE_SEGS segments. */
export declare function sagging(a: V, b: V, sag: number, n?: number): V[];
/** Every ribbon above the street: the aerials' masts, booms, elements, lashings and cables, every wire and the washing lines. */
export declare function roofRods(plan: RoofPlan): Rod[];
/** A ribbon geometry from rods: each polyline a strip, two vertices a point (its tangent the mean of its two segments'), their side (-1,
 * 1) and the rod's real width, its colour (linear). coded.ts wireMaterial turns each strip to face the camera, at least uMinPx wide. */
export declare function rodGeometry(THREE: typeof T, rods: readonly Rod[]): T.BufferGeometry;
export type RoofProps = {
    group: T.Group;
    meshes: Record<"wires" | "solids", T.Mesh>;
    plan: RoofPlan;
    rods: Rod[];
    /** Draw only the lane's pieces (the camera is down in the lane: nothing on the roofs can be seen), or everything. */
    laneOnly(on: boolean): void;
};
/** Everything above the street, two meshes (pics: `names`, Wire and Dish by default): the ribbons, and the solids with the washing. Neither casts into the sun's
 * shadow (they are too thin, or too small, to throw one that reads); the solids and the washing take the shadows on them. */
export declare function makeRoofProps(THREE: typeof T, plan: RoofPlan, pics: Pictures, names?: readonly [string, string]): RoofProps;
export {};
