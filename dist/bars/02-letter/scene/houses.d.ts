import type * as T from "three";
import { type Unit } from "./oldtown.js";
type V = [number, number, number];
/** The surfaces every house type fills, in its geometry's group order. */
export declare const SLOTS: readonly ["Wall", "Slate", "Clay", "Window", "Dressing", "Iron"];
/** T1 terrace, T2 detached (hipped), T3 tall land (crow-stepped), T4 cottage row (dormers), T5 parapet front. */
export declare const HOUSE_TYPES: readonly [0, 1, 2, 3, 4];
export type HouseType = (typeof HOUSE_TYPES)[number];
export declare const TYPE_NAMES: readonly ["terrace", "detached", "tall land", "cottage row", "parapet front"];
/** The town's window grid, for the wall shader (coded.ts): the same numbers the geometry below is built from. */
export declare const TOWN_GRID: {
    readonly top: -0.3;
    readonly storeys: readonly [0.36, 0.4, 0.33, 0.33, 0.4];
    readonly w: 0.14;
    readonly h: readonly [0.24, 0.24, 0.19, 0.19, 0.24];
    readonly geoRows: 4;
    readonly ground: 0.44;
    readonly gap: 0.05;
    readonly long: readonly [readonly [-0.22, 0.22], readonly [-0.22, 0.22], readonly [-0.22, 0.22], readonly [-0.22, 0.22], readonly [-0.3, 0, 0.3]];
    readonly gable: readonly [readonly [], readonly [0], readonly [0], readonly [], readonly []];
};
/** A house body's walls carry its type in their texture coordinate (u = 2 * (BODY_MARK + type) + u), so the wall shader knows its grid. */
export declare const BODY_MARK = 20;
/** A window's own number in its house rides in its texture coordinate: u = 2 * slot + (0..1). The sill under it carries the same number,
 * so the window's shader and the sill's agree on whether the room behind is lit. Slot 0 is no window. Pots carry theirs the same way. */
export declare const RIDGE_SLOT = 63;
/** A stack on a house type, local units: its section (x, z), its middle (x, z), its foot and its top (the cap's underside), and its pots
 * in a row along x (or along z). */
export type StackDef = {
    size: readonly [number, number];
    at: readonly [number, number];
    y0: number;
    y1: number;
    pots: number;
    alongZ: boolean;
};
/** The stacks of each house type (buildHouse), in one table, so the roof's props (props.ts: aerials, cowls) stand on them. */
export declare const STACKS: readonly (readonly StackDef[])[];
/** A stack's cap is this tall over its top; a pot stands on the cap, short and tall in turn. */
export declare const STACK_CAP = 0.028;
export declare const POT: {
    readonly r: 0.022;
    readonly foot: 0.028;
    readonly h: readonly [0.11, 0.15];
};
/** Where each pot of a stack stands along its row, local units from the stack's middle. */
export declare function potOffsets(s: StackDef): number[];
/** A downpipe's texture coordinate (u = 2 * PIPE_MARK + u): the iron's shader (coded.ts) draws its socket and bracket at every length. */
export declare const PIPE_MARK = 30;
/**
 * The tall land's crow-stepped gables, local units. Three steps a side over walls ±HX, the roof rising RISE: the treads
 * at Y1 (out to E, past the long walls, in to S1), Y2 (S1 to S2) and Y3 (the top, ±S2), each step standing 0.05 proud of the roof line.
 * Each tread carries a cap stone CAP tall, overhanging the gable's faces by OZ and its riser by OX; at each foot a skewputt, a squared
 * block jutting PUTT past the wall's end. The wall shader shades the risers under the caps (CROW_MARK), the dressing shader cuts the
 * caps into stones (CROW_STONE).
 */
export declare const CROW: {
    readonly hx: 0.35;
    readonly rise: 0.5;
    readonly e: number;
    readonly s1: number;
    readonly s2: number;
    readonly y1: number;
    readonly y2: number;
    readonly y3: number;
    readonly t: 0.06;
    readonly cap: 0.026;
    readonly oz: 0.009;
    readonly ox: 0.014;
    readonly putt: {
        readonly out: 0.03;
        readonly y0: -0.035;
        readonly y1: 0.03;
        readonly inn: 0.03;
    };
};
/** A crow gable's wall carries u = 2 * CROW_MARK + 0.5 (its v as the extrusion made it), so the wall shader knows a step's riser. */
export declare const CROW_MARK = 11;
/** A crow gable's cap stones and skewputts carry v = 4, so the dressing shader cuts them as the steps' stones. */
export declare const CROW_STONE = 4;
/** One house type's geometry, six groups in SLOTS order. */
export declare function buildHouse(THREE: typeof T, type: HouseType): T.BufferGeometry;
/** Where the letter comes down on the landing house's slates (its spine), world units (take.ts ROOF). */
export declare const LANDING_ROOF: V;
/** The landing house's own frame: its walls' top at its middle (take.ts places it so). */
export declare const LANDING_AT: V;
/** The landing house's brick chimney (shapes.ts chimney): its size and the middle of its foot, world units. Its stack runs from the foot
 * up `size[1]`, a cap over it, and two pots in a row along z (each 0.22 of the stack's depth off its middle). */
export declare const LANDING_CHIMNEY: {
    size: V;
    base: V;
};
/** The landing house (the roof the letter comes down on), in its own frame: its walls ±half wide (x) and ±depth / 2 deep (z), their
 * top at y 0 and their foot 8 down, under `gable(half, rise, depth, over, thick)`. The wall shader (coded.ts) reads the same numbers
 * for the quoins at its corners and the stain under its skews. */
export declare const LANDING: {
    readonly half: 2.5;
    readonly rise: 1.5;
    readonly depth: 3.4;
    readonly over: 0.12;
    readonly thick: 0.05;
};
/**
 * The landing house's body and slates: one solid of stone from the street to the gable's apex (its gable ends are the wall itself,
 * with no seam at the eaves), and the slates of `gable(...)`, unchanged. Groups in SLOTS order.
 */
export declare function landingHouse(THREE: typeof T): T.BufferGeometry;
/**
 * What the landing house gains, in its own frame (LANDING), without moving its slates: a ridge of tiles, a gutter and downpipe on the
 * side away from the lane, two storeys of windows with sills and dressed margins on both long walls, and on each gable end: skew copes
 * along both rakes with skewputts at the eaves, two windows to a storey (one of them blocked), a small attic light high in the gable,
 * and two tie-plates. The lane side has no gutter: the letter slides off that eave (15.7 to 16.4 s) and would pass through it. The
 * skews stand 0.025 above the slates and lie only over the slates' ends (z over 1.72), well clear of the letter's slide (z under 0.6).
 */
export declare function landingDressing(THREE: typeof T): T.BufferGeometry;
/**
 * The near gable's skews (face 2, toward the camera's way in), in the landing's frame: flush with the slates over their ends, from just
 * outside the gable's face to the slates' end, with their skewputts. The camera comes down over this gable (12.3 to 13.5 s); standing
 * above the slates, the copes brought it up to 0.026 nearer the house than before they were set flush. Flush, nothing of them is nearer the camera
 * than the slates' own end. Their tops lie in the slates' top plane, so take.ts draws them a few depth steps nearer, and where the two
 * meet the stone shows. Dressing only (the house's own stone, v = LANDING_STONE).
 */
export declare function landingSkews(THREE: typeof T): T.BufferGeometry;
export type HouseAt = {
    /** Its place in the old 300-house grid (25 rows of 12). */
    i: number;
    row: number;
    col: number;
    x: number;
    z: number;
    /** Its walls' top, after any lowering. */
    top: number;
    /** Its width (its old uniform scale) and its scale on each axis, as fractions of w. */
    w: number;
    sx: number;
    sy: number;
    sz: number;
    turn: number;
    type: HouseType;
    /** False for the houses cleared off the landing roof and the lane. */
    stand: boolean;
    /** Its terrace run: houses in one column and one 3-row band. The wall shader finds the same run from the house's place. */
    run: string;
    /** How far its top was lowered (a cottage row), local units. */
    lower: number;
    /** `?look=real` only: the houses that stand in its cell (oldtown.ts growTown). */
    units?: Unit[];
};
/** The run key from a house's place, as the wall shader works it out (coded.ts, wall): column and 3-row band. */
export declare function runOf(x: number, z: number): [number, number];
/** The houses that stand inside the lane's walls: their eaves (and windows) must face the lane. */
export declare const LANE_WALLS: number[];
/**
 * Where every house stands. The first generator (seed 7) is drawn exactly as the town always drew it (six draws a house, 300
 * houses), so every place, height and width is unchanged, and the night's stars, drawn next from the same generator, stay put.
 * A second generator (seed 101) picks each house's type, its turn and its shrink. A house only ever shrinks inside its old box.
 */
/** real: `?look=real`, the varied town. Without it the layout is the take's. */
export declare function townLayout(roof: V, outletZ: number, real?: boolean): {
    houses: HouseAt[];
    rnd: () => number;
};
/** The instance matrix of a house: at its place, turned, scaled by its width on each axis. */
export declare function houseMatrix(THREE: typeof T, h: HouseAt): T.Matrix4;
/** The street's level: the lane's pavement top (street.ts, STREET_Y + 0.13), so a house's ground floor, its plinth and its doors stand
 * on it and are not buried under the pavement (the ground's own top, take.ts, is 0.13 lower and seen nowhere else). */
export declare const STREET_LEVEL = -8.82;
/** The setts' top (street.ts, STREET_Y + 0.09). The lane has its pavement on one side only: the houses across from it stand on the
 * setts, 0.04 lower, and their doors, pends and plinths come down to them. */
export declare const SETT_LEVEL = -8.86;
/** The street a lane house's front stands on, from where the house stands: the setts across the lane, else the pavement. */
export declare function streetUnder(x: number): number;
/** The lane's middle, across x (townLayout's lane, x -4.4 to -1.5): a lane house's front is the long wall that faces it. */
export declare const LANE_MID = -2.95;
/** What stands in a ground-floor bay (0 a door, 1 a pend, 2 a barred window, 3 a blocked opening, 4 a window): a door in the first bay,
 * then by the house's column and row and the bay's number along the face, by whole-number arithmetic (the wall shader, coded.ts, works
 * out the same). Along the lane that gives two pends, a blocked opening, two barred windows and two plain ones. */
export declare function groundBay(col: number, row: number, bay: number): number;
/** The rows of shader windows on a house: the storeys from GEO_ROWS down to the lowest whose window clears the ground floor. */
export declare function shaderRows(type: HouseType, ground: number): number[];
export declare const GROUND_OPENINGS: {
    readonly door: readonly [0.12, 0.27];
    readonly pend: readonly [0.2, 0.32];
    readonly window: readonly [0.14, 0.2];
    readonly plinth: 0.06;
    readonly step: 0.025;
    readonly sill: 0.07;
    readonly margin: 0.022;
};
/**
 * The lane's fronts: what stands out of the lane houses' street walls (LANE_WALLS) below the geometric storeys, as one geometry in
 * the world's frame: a stone sill under every shader window, a plinth (broken at each door and pend), a string course over the ground
 * floor, an architrave at each door or pend and a step on the street at each door, iron bars over the barred windows, and a downpipe
 * between the bays. The openings themselves are the wall shader's (coded.ts), from the same grid. Nothing stands more than 0.015 (local) out of a wall, inside the sills' old 0.035, so the
 * lane is as wide as it was. Every piece's u is 0.5 (no window number, so no sill glows); v is 0.5, or PLINTH_STONE on a plinth.
 */
export declare function laneFronts(THREE: typeof T, houses: HouseAt[]): T.BufferGeometry;
/** A house's footprint on the ground, in the world's frame: its middle (x, z), its half extents across x and z, and its walls' top. */
export type Foot = {
    x: number;
    z: number;
    hx: number;
    hz: number;
    top: number;
};
/** A standing house's footprint: its body (half 0.5 across its long walls, 0.35 on a tall land, half 0.5 along them), turned and scaled. */
export declare function footOf(h: HouseAt): Foot;
/** The landing house's footprint (take.ts sets it at the roof the letter lands on, `roof`, the slates' spine): LANDING's half width across
 * x, half its depth along z, its walls' top under the spine. */
export declare function landingFoot(roof: readonly [number, number, number]): Foot;
/** A lane front's foot: [z near, z far, x of its face, its eaves' y]. */
export type LaneFoot = readonly [number, number, number, number];
/** How many fronts each side of the lane can hold (the lane floor's shader reads this many, coded.ts LANE). */
export declare const LANE_FEET_N = 8;
/**
 * The fronts that stand along the lane, each side near to far (z falling), from the town's layout: on the setts' side every standing
 * house whose middle lies beyond the setts' edge (LANE_PLAN.road) and whose lane face stands within a unit of it, on the pavement's side
 * the same beyond HOUSE_BACK, and the landing house (its wall is the pavement's edge, KERB); each only if it reaches along the lane
 * (LANE_PLAN.nearZ to END_Z). The lane floor's shader darkens the paving by its distance to the nearest face's foot and lets in the sky
 * between the two sides' mean faces and eaves.
 */
export declare function laneFeet(houses: readonly HouseAt[], roof: readonly [number, number, number]): {
    setts: LaneFoot[];
    pavement: LaneFoot[];
};
/** The town's grid of footprints for the ground's shader (coded.ts YARD), one texel a house at its place in the old grid (column i % 12,
 * row i / 12): its middle x and z, its half extents packed as floor(hx * 1000) + hz (0 for a house that does not stand), its walls' top. */
export declare const GROUND_GRID: {
    readonly cols: 12;
    readonly rows: 25;
};
export declare function groundFeet(houses: readonly HouseAt[]): Float32Array<ArrayBuffer>;
/** A lane front's ground-floor bay: its middle along the lane (z), what stands in it (groundBay), and the half width of its opening with
 * its margin, world units. */
export type LaneBay = {
    z: number;
    kind: number;
    half: number;
};
/**
 * A lane house's street face in the world's frame, as laneFronts and the wall shader set it out: the face's x, which way the lane lies
 * from it (out, +1 toward +x), its ends along z, the street it stands on and the datum its ground floor is set from (world y), the top of
 * its string course, its ground-floor bays (a door's step stands out a little more than its margin: `step`, half its width), the z of
 * each downpipe, and the house's scale (w times sy, local to world up the face).
 */
export type LaneFace = {
    i: number;
    x: number;
    out: number;
    z0: number;
    z1: number;
    street: number;
    datum: number;
    course: number;
    bays: LaneBay[];
    pipes: number[];
    step: number;
    up: number;
};
export declare function laneFaces(THREE: typeof T, houses: readonly HouseAt[]): LaneFace[];
export {};
