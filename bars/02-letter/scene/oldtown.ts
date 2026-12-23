// `?look=real` only: a town that grew over three hundred years. Every house is its own: its plot's width, its storeys, its roof, its walls,
// its windows and what hangs in them all come from a seeded hash of its place, and no house may repeat its neighbour (growTown). A
// house here is a `Unit`; a cell of the old grid (houses.ts townLayout) holds one to three of them, side by side along the lane between
// two columns. The houses are built once, in the world's frame, and merged by band of three rows into three surfaces: the fabric
// (oldtown-look.ts: walls, stone, wood, iron, clay, leaves), the roofs and the panes. 1 unit is about 4.7 m. Every number is by eye.
import type * as T from "three";
import { LANDING, LANDING_AT, LANDING_CHIMNEY, LANE_WALLS, STREET_LEVEL, laneFaces, type HouseAt, type LaneFace } from "./houses.js";
import { groundMap, townPlan, type Box2, type Plot } from "./townplan.js";
import { landmarks, treeAt } from "./landmarks.js";

type V = [number, number, number];
type C3 = readonly [number, number, number];

// ---- the seeded picks ----

/** A number in [0, 1) from three whole numbers (an integer mix, the same on every machine). */
export function pick(i: number, j: number, k = 0): number {
  let h = Math.imul(i + 1013, 374761393) ^ Math.imul(j + 77, 668265263) ^ Math.imul(k + 7, 2147483647 - 58);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = Math.imul(h ^ (h >>> 16), 1911520717);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}
export const mix = (a: number, b: number, k: number): number => a + (b - a) * k;
const ease = (x: number, a: number, b: number): number => {
  const k = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return k * k * (3 - 2 * k);
};
/** One of a weighted list, by a number in [0, 1). */
function choose<Q>(list: readonly (readonly [Q, number])[], r: number): Q {
  const sum = list.reduce((a, [, w]) => a + w, 0);
  let x = r * sum;
  for (const [q, w] of list) if ((x -= w) < 0) return q;
  return list[list.length - 1]![0];
}
export const lin = (hex: number): C3 => {
  const f = (v: number): number => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return [f(((hex >> 16) & 255) / 255), f(((hex >> 8) & 255) / 255), f((hex & 255) / 255)];
};

// ---- the ground ----

/** How far the ground stands over the lane's level at a place. The lane and the houses along it stand on the flat; away from it the town
 * climbs: up both sides of the valley, toward the first room's window, and behind the culvert's end. */
export function hillAt(x: number, z: number): number {
  // The right bank starts to climb at the lane's own back walls; the left past the houses that front it.
  const right = 3.2 * ease(x, -0.3, 8.8) * ease(z, -36, -24) + 3.2 * ease(x, 3, 12) * (1 - ease(z, -36, -24));
  const left = 3.2 * ease(-x, 6.4, 13.5);
  const side = right + left + 1.6 * ease(Math.abs(x), 14, 28);
  const near = 2.7 * ease(z, -19, -9);
  const far = 2.8 * ease(-z, 42, 64);
  return Math.min(side + (near + far) * Math.max(1 - side / 5.5, 0), 5.4);
}

// ---- a house ----

export const ROOFS = ["gable", "street gable", "hipped", "half-hip", "mansard", "parapet"] as const;
export type RoofKind = (typeof ROOFS)[number];
export const WALLS = ["brick", "ashlar", "rubble", "limewash", "render", "boards"] as const;
export type WallKind = (typeof WALLS)[number];
/** Two over two, six over six, casements under a transom, a low cottage light, plate-glass sashes, a tall cross window. */
export const WINDOWS = ["sash 2/2", "sash 6/6", "casement", "cottage", "sash 1/1", "cross"] as const;
export type WindowKind = (typeof WINDOWS)[number];
export const COVERS = ["slate", "pantile", "plain tile", "lead"] as const;
export type Cover = (typeof COVERS)[number];

/** A chimney stack in the world: its middle, half sizes, foot and top (its cap's underside), its lean, and each pot [across, height, radius]. */
export type UnitStack = { x: number; z: number; hx: number; hz: number; y0: number; y1: number; lean: [number, number]; pots: [number, number, number][]; alongZ: boolean; wall: WallKind; color: C3 };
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
  roof: { kind: RoofKind; axis: "x" | "z"; rise: number; off: number; sag: number; cover: Cover; color: C3; over: number };
  wall: { kind: WallKind; color: C3; band: number; bandColor: C3 };
  win: { kind: WindowKind; w: number; h: number; cols: number; paint: C3; surround: 0 | 1 | 2; arch: number; shutters: C3 | null };
  stacks: UnitStack[];
  /** A lower part built on to one side (x), its width and its walls' top. */
  annex: { side: 1 | -1; w: number; eaves: number; cover: Cover } | null;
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

const LIME: readonly (readonly [number, number])[] = [
  [0xd6cdb8, 3], [0xb8965e, 1.6], [0xb08a7a, 1.4], [0x8f9897, 1.4], [0x949883, 1.4], [0xcac5b8, 3], [0xa06a4e, 0.9], [0x9f9786, 3], [0xa5864f, 1], [0x8c6055, 0.7], [0x857361, 1.6], [0xc6ba98, 2],
];
const STONE: readonly (readonly [number, number])[] = [[0xb09a78, 3], [0x9c9484, 3], [0x867d70, 2], [0xb3936a, 1.5], [0x77716a, 1.4]];
const BRICK: readonly (readonly [number, number])[] = [[0x8f5442, 3], [0x744839, 2.4], [0xa3835c, 1.6], [0x82594a, 2], [0xc9c0b0, 0.9]];
const BOARD: readonly (readonly [number, number])[] = [[0x3a3a38, 2], [0xcfcabb, 2], [0x7b8a86, 1], [0x6b3a30, 1]];
const PAINT: readonly (readonly [number, number])[] = [[0xe4e0d4, 6], [0xcfc8b4, 2], [0x3f5148, 1], [0x5b4632, 1.4], [0x2c3a4a, 0.8], [0x7a8a86, 0.8]];
const SHUTTER: readonly (readonly [number, number])[] = [[0x4c6152, 2], [0x5e7a86, 1.4], [0x7a3b30, 1], [0x8b8574, 1], [0x3b3f3c, 1]];
const SLATES: readonly (readonly [number, number])[] = [[0x565c66, 3], [0x5f6460, 2], [0x4c4f55, 2], [0x6a6370, 1]];
const PANS: readonly (readonly [number, number])[] = [[0x9c5638, 3], [0x86503a, 2], [0xa86a45, 1.5], [0x6f4638, 1.5]];
const PLAIN: readonly (readonly [number, number])[] = [[0x7a4a38, 3], [0x64443a, 2], [0x8a5a42, 2]];
export const LEAD: C3 = lin(0x7c838a);

/** The landing house as one more unit, so its walls are built as every other house's are. Its roof is its own (landingSlates). */
export function landingUnit(): Unit {
  const [x, y, z] = LANDING_AT;
  return {
    i: 990, k: 0, x0: x - LANDING.half, x1: x + LANDING.half, z0: z - LANDING.depth / 2, z1: z + LANDING.depth / 2,
    ground: STREET_LEVEL, floors: 6, storey: (y - STREET_LEVEL) / 6, eaves: y,
    roof: { kind: "gable", axis: "z", rise: LANDING.rise, off: 0, sag: 0, cover: "slate", color: lin(0x565c66), over: LANDING.over },
    wall: { kind: "rubble", color: lin(0xb29a76), band: 0, bandColor: [1, 1, 1] },
    win: { kind: "sash 6/6", w: 0.25, h: 0.42, cols: 4, paint: lin(0xd9d4c6), surround: 2, arch: 0, shutters: null },
    stacks: [], annex: null, dormers: 0, next: [null, null], lane: true, detail: 2, seed: 0.41,
  };
}

const ROOF_ODDS: readonly (readonly [RoofKind, number])[] = [["gable", 4.2], ["street gable", 1.7], ["hipped", 1.6], ["half-hip", 0.4], ["mansard", 1.3], ["parapet", 1.2]];
const WALL_ODDS: readonly (readonly [WallKind, number])[] = [["brick", 2.6], ["ashlar", 1.1], ["rubble", 2], ["limewash", 3], ["render", 2.6], ["boards", 0.5]];
const WIN_ODDS: readonly (readonly [WindowKind, number])[] = [["sash 2/2", 2], ["sash 6/6", 2.4], ["casement", 2], ["cottage", 1.4], ["sash 1/1", 1.4], ["cross", 1.6]];
const WIN_SIZE: Record<WindowKind, readonly [number, number]> = { "sash 2/2": [0.19, 0.32], "sash 6/6": [0.2, 0.35], casement: [0.22, 0.26], cottage: [0.27, 0.18], "sash 1/1": [0.22, 0.33], cross: [0.17, 0.34] };
const FLOOR_ODDS: readonly (readonly [number, number])[] = [[1, 0.35], [2, 3.4], [3, 3.6], [4, 1.1], [5, 0.3]];

/** A house's own pick of everything, at its place, on try `n`. */
function draw(i: number, k: number, box: [number, number, number, number], n: number, lane: boolean, row: number): Unit {
  const r = (q: number): number => pick(i * 8 + k, q, n);
  const [x0, x1, z0, z1] = box;
  const W = x1 - x0;
  const L = z1 - z0;
  const ground = STREET_LEVEL - 0.08 + (lane ? 0.08 : hillAt((x0 + x1) / 2, (z0 + z1) / 2));
  let floors = choose(FLOOR_ODDS, r(1));
  // The lane's houses carry the wires over it and close it in: three storeys or four, and one of five.
  if (lane) floors = Math.max(3, Math.min(floors + 1, 5));
  // They stand taller toward the landing house, so it does not stand up alone.
  if (!lane && row >= 6 && row <= 11 && x1 > -1 && x0 < 5) floors = Math.min(floors + 1 + (r(41) < 0.4 ? 1 : 0), 5);
  const storey = mix(0.49, 0.62, r(2));
  const eaves = ground + floors * storey + mix(0.02, 0.14, r(3));
  let kind = choose(ROOF_ODDS, r(4));
  if (kind === "street gable" && L > 1.5) kind = "gable";
  if (kind === "hipped" && L < 1) kind = "half-hip";
  if (floors < 2 && kind === "parapet") kind = "gable";
  const axis = kind === "street gable" || ((kind === "half-hip" || kind === "gable") && L < 1.15 && r(5) < 0.35) ? "x" : "z";
  const span = axis === "z" ? W : L;
  const pitch = kind === "parapet" ? 0.16 : kind === "hipped" ? mix(0.5, 0.78, r(6)) : mix(0.62, 1.08, r(6));
  const rise = kind === "mansard" ? mix(0.42, 0.55, r(6)) : Math.min((span / 2) * pitch, 0.78);
  const cover: Cover = kind === "parapet" ? "lead" : choose([["slate", 4], ["pantile", 2.6], ["plain tile", 2]], r(7));
  const wall = choose(WALL_ODDS, r(8));
  const wc = wall === "brick" ? BRICK : wall === "ashlar" || wall === "rubble" ? STONE : wall === "boards" ? BOARD : LIME;
  const wk = choose(WIN_ODDS, r(10));
  const [w0, h0] = WIN_SIZE[wk];
  const ww = w0 * mix(0.88, 1.12, r(11));
  const wh = Math.min(h0 * mix(0.88, 1.1, r(12)), storey * 0.66);
  const cols = Math.max(1, Math.min(Math.floor((L - 0.1) / (ww + mix(0.16, 0.34, r(13)))), 5));
  // One tone up or down: houses limed in one colour still weather apart.
  const tone = mix(0.78, 1.12, r(14));
  const tint = (c: C3, m = tone): C3 => [c[0] * m, c[1] * m, c[2] * m];
  const band = wall !== "ashlar" && r(15) < 0.4 ? storey * mix(0.92, 1.05, r(16)) : 0;
  const u: Unit = {
    i, k, x0, x1, z0, z1, ground, floors, storey, eaves,
    roof: { kind, axis, rise, off: kind === "gable" && r(17) < 0.4 ? mix(-0.22, 0.22, r(18)) : 0, sag: kind === "parapet" ? 0 : mix(0.004, 0.055, r(19) ** 2), cover, color: tint(lin(choose(cover === "slate" ? SLATES : cover === "pantile" ? PANS : PLAIN, r(20))), mix(0.8, 1.15, r(21))), over: mix(0.035, 0.07, r(22)) },
    wall: { kind: wall, color: tint(lin(choose(wc, r(9)))), band, bandColor: tint(lin(choose(LIME, r(23)))) },
    win: { kind: wk, w: ww, h: wh, cols, paint: lin(choose(PAINT, r(24))), surround: choose([[0, 3], [1, 3], [2, 2]] as const, r(25)), arch: (wall === "brick" || wall === "render") && r(26) < 0.4 ? (r(27) < 0.35 ? 0.5 : 0.14) : 0, shutters: wk !== "cottage" && r(28) < 0.24 ? lin(choose(SHUTTER, r(29))) : null },
    stacks: [],
    annex: null,
    dormers: 0,
    next: [null, null],
    lane,
    detail: row < 11 ? 2 : row < 16 ? 1 : 0,
    seed: r(30),
  };
  if (cover === "lead") u.roof.color = LEAD;
  if ((kind === "mansard" || (kind === "gable" && axis === "z" && rise > 0.55)) && r(31) < 0.75) u.dormers = 1 + Math.floor(r(32) * Math.min(3, L / 0.55));
  // A lower part built on to one side: a scullery, a stair, a wash-house.
  if (!lane && W > 1.45 && r(33) < 0.42) {
    const w = mix(0.32, 0.5, r(34));
    const side = r(35) < 0.5 ? -1 : 1;
    u.annex = { side, w, eaves: ground + Math.max(1, Math.min(floors - 1, 1 + Math.floor(r(36) * 2))) * storey - 0.02, cover: choose([["slate", 2], ["pantile", 2], ["lead", 1]], r(37)) };
    if (side < 0) u.x0 += w;
    else u.x1 -= w;
  }
  return u;
}

/** A house on a plot of the plan (townplan.ts), on try `n`; a terrace's houses all take their run's picks. */
function onPlot(q: Plot, id: number, n: number): Unit {
  const box: [number, number, number, number] = [q.x - q.hx, q.x + q.hx, q.z - q.hz, q.z + q.hz];
  const like = q.terrace && n === 0 ? 4000 + q.run : 5000 + id;
  const u = draw(like, 0, box, n, false, 30);
  const r = (k: number): number => pick(id, 800 + k, n);
  // The camera's road runs over x 0 from the first room to the landing roof.
  const far = Math.hypot(q.x, q.z - Math.min(Math.max(q.z, -27), -4));
  u.detail = far < 9 ? 2 : far < 21 ? 1 : 0;
  Object.assign(u, { i: 2000 + id, turn: q.turn, seed: pick(id, 830) });
  if (q.low) {
    // A workshop or a stable: one floor, or a loft over it, under a plain roof.
    u.floors = r(1) < 0.7 ? 1 : 2;
    u.eaves = u.ground + u.floors * u.storey * 0.92;
    u.roof = { ...u.roof, kind: r(2) < 0.4 ? "gable" : r(2) < 0.7 ? "half-hip" : "hipped", axis: "z", rise: q.hx * mix(0.75, 1.1, r(3)), off: 0 };
    if (u.roof.cover === "lead") Object.assign(u.roof, { cover: "pantile", color: lin(choose(PANS, r(4))) });
    Object.assign(u, { annex: null, dormers: 0 });
    return u;
  }
  // Its street front carries the lower part's place at the back only.
  if (u.annex && u.annex.side === q.front) {
    if (u.annex.side < 0) u.x0 -= u.annex.w;
    else u.x1 += u.annex.w;
    u.annex = null;
  }
  // A row is roofed in one line: its ridge runs along the street.
  if (q.terrace && (u.roof.kind === "hipped" || u.roof.kind === "half-hip" || (u.roof.axis === "x" && u.roof.kind !== "street gable"))) {
    const g = pick(q.run, 832, n);
    const kind = g < 0.4 ? "gable" : g < 0.7 ? "mansard" : "parapet";
    u.roof = { ...u.roof, kind, axis: "z", off: 0, rise: kind === "mansard" ? 0.48 : kind === "parapet" ? q.hx * 0.16 : Math.min(q.hx * mix(0.7, 0.95, pick(q.run, 831)), 0.78) };
    if (kind === "parapet") Object.assign(u, { dormers: 0 });
  }
  if (q.hz > 0.95) {
    // A big house: another floor and a roof to match.
    if (u.floors < 3) [u.floors, u.eaves] = [u.floors + 1, u.eaves + u.storey];
    if (u.roof.kind === "gable") u.roof.rise = Math.max(u.roof.rise, 0.62);
    u.win.cols = 9;
  }
  return u;
}

/** Whether two houses side by side could be told apart at a glance: never the same height, roof, wall or window. */
export function alike(a: Unit, b: Unit): boolean {
  const ha = a.eaves - a.ground + a.roof.rise * 0.5;
  const hb = b.eaves - b.ground + b.roof.rise * 0.5;
  // The colour of the walls counts too: two limewashed houses of one tone read as one house.
  const near = Math.hypot(...([0, 1, 2] as const).map((k) => Math.sqrt(a.wall.color[k]) - Math.sqrt(b.wall.color[k]))) < 0.12;
  const same = [a.roof.kind === b.roof.kind, a.wall.kind === b.wall.kind, a.win.kind === b.win.kind, near].filter(Boolean).length;
  const [ta, tb] = [ridgeOf(a) - a.ground, ridgeOf(b) - b.ground];
  return Math.abs(ha - hb) / Math.max(ha, hb) < 0.05 || Math.abs(ta - tb) / Math.max(ta, tb) < 0.055 || Math.abs(a.eaves - b.eaves) < 0.07 || same > 1 || a.win.kind === b.win.kind;
}

/** The stacks of a house: on a party wall or a gable, or through the ridge. */
function stacksFor(u: Unit): UnitStack[] {
  const r = (q: number): number => pick(u.i * 8 + u.k, 100 + q);
  if (u.i >= 2000 && u.floors === 1 && r(0) < 0.6) return [];
  const n = u.k === 0 ? (r(0) < 0.3 ? 2 : 1) : r(0) < 0.62 ? 1 : 0;
  const top = u.eaves + (u.roof.kind === "parapet" ? 0.14 : u.roof.rise);
  const xc = (u.x0 + u.x1) / 2;
  const zc = (u.z0 + u.z1) / 2;
  const out: UnitStack[] = [];
  for (let s = 0; s < n; s++) {
    const pots = 1 + Math.floor(r(10 + s) * r(20 + s) * 4.2);
    const along = pots * 0.062 + 0.05 + 0.03 * r(30 + s);
    const across = mix(0.085, 0.12, r(40 + s));
    const inside = across + 0.012;
    let x: number;
    let z: number;
    let alongZ = false;
    if (u.roof.axis === "z") {
      const end = (s === 0) === r(50) < 0.5 ? 1 : -1;
      z = u.roof.kind === "hipped" ? zc + end * (u.z1 - u.z0) * 0.22 : end > 0 ? u.z1 - inside : u.z0 + inside;
      x = xc + (u.roof.off + (r(60 + s) - 0.5) * 0.3) * (u.x1 - u.x0) * 0.5;
    } else {
      alongZ = true;
      const end = (s === 0) === r(50) < 0.5 ? 1 : -1;
      x = end > 0 ? u.x1 - inside - 0.02 : u.x0 + inside + 0.02;
      z = zc + (r(60 + s) - 0.5) * 0.24 * (u.z1 - u.z0);
    }
    const y1 = top + mix(0.1, 0.34, r(70 + s));
    out.push({
      x, z, hx: alongZ ? across : along, hz: alongZ ? along : across, y0: u.eaves - 0.1, y1,
      lean: [(r(80 + s) - 0.5) * 0.07, (r(90 + s) - 0.5) * 0.07],
      pots: Array.from({ length: pots }, (_, j) => [(j - (pots - 1) / 2) * 0.115 + (r(110 + s * 8 + j) - 0.5) * 0.02, r(130 + s * 8 + j) < 0.16 ? 0 : mix(0.06, 0.17, r(150 + s * 8 + j)), mix(0.02, 0.03, r(170 + s * 8 + j))]),
      alongZ, wall: r(180 + s) < 0.68 ? "brick" : u.wall.kind === "brick" ? "render" : u.wall.kind, color: r(180 + s) < 0.68 ? lin(choose(BRICK, r(190 + s))) : u.wall.color,
    });
  }
  return out;
}

/** How high a house stands (its ridge). */
export const ridgeOf = (u: Unit): number => u.eaves + (u.roof.kind === "parapet" ? 0.14 : u.roof.rise);

/** A place of a house's own frame in the world. */
export function placeOf(u: Unit, x: number, z: number): [number, number] {
  if (!u.turn) return [x, z];
  const [cx, cz] = middle(u);
  const [c, s] = [Math.cos(u.turn), Math.sin(u.turn)];
  return [cx + (x - cx) * c + (z - cz) * s, cz - (x - cx) * s + (z - cz) * c];
}
/** What a house turns about: its plot's middle. A lower part built on to it lies in its plot, beside its box. */
function middle(u: Unit): [number, number] {
  const a = u.annex;
  return [(u.x0 - (a && a.side < 0 ? a.w : 0) + u.x1 + (a && a.side > 0 ? a.w : 0)) / 2, (u.z0 + u.z1) / 2];
}

/** The cells of the old grid that keep their houses: those that front the lane, and the one by the landing roof whose stack carries a wire. */
const keeps = (h: HouseAt): boolean => (h.col === 3 && h.row >= 3 && h.row <= 12) || (h.col === 5 && h.row >= 3 && h.row <= 12) || h.i === 90;
let off: Unit[] = [];

/**
 * Regrows the take's layout as the old town: the cells along the lane get their houses (`units`), and their box and top become theirs. Every
 * other standing cell gets the houses of the plan's streets (townplan.ts) that stand on its ground, which may be none. The
 * lane's houses keep their place, footprint, type and bays, since the kit fronts and the lane's props stand on them.
 */
export function growTown(houses: HouseAt[]): void {
  const at = (row: number, col: number): HouseAt | undefined => {
    const h = row >= 0 && row < 25 && col >= 0 && col < 12 ? houses[row * 12 + col] : undefined;
    return h?.stand ? h : undefined;
  };
  // Each cell's box first, from the old places: neighbours in a column meet, or leave a close between them.
  const boxes = new Map<HouseAt, [number, number, number, number]>();
  for (const h of houses) {
    if (!h.stand) continue;
    if (LANE_WALLS.includes(h.i)) {
      const hx = (h.type === 2 ? 0.35 : 0.5) * h.w * h.sx;
      boxes.set(h, [h.x - hx, h.x + hx, h.z - 0.5 * h.w * h.sz, h.z + 0.5 * h.w * h.sz]);
      continue;
    }
    const [l, r, near, far] = [at(h.row, h.col - 1), at(h.row, h.col + 1), at(h.row - 1, h.col), at(h.row + 1, h.col)];
    const room = (o: HouseAt | undefined): number => (o ? Math.abs(o.x - h.x) / 2 - 0.2 : 0.86);
    const hw = Math.max(0.55, Math.min(mix(0.68, 0.96, pick(h.i, 901)), room(l), room(r)));
    // The close between this cell and the next one down the column, by the farther cell's own hash, so both agree on it.
    const edge = (a: HouseAt, b: HouseAt): [number, number] => {
      const open = pick(b.i, 902) < 0.34 ? mix(0.2, 0.55, pick(b.i, 903)) : 0;
      const lane = LANE_WALLS.includes(a.i) ? a.z - 0.5 * a.w * a.sz : null;
      const lane2 = LANE_WALLS.includes(b.i) ? b.z + 0.5 * b.w * b.sz : null;
      if (lane !== null) return [lane, lane - open - 0.004];
      if (lane2 !== null) return [lane2 + open + 0.004, lane2];
      const m = (a.z + b.z) / 2;
      return [m + open / 2, m - open / 2];
    };
    const z1 = near ? edge(near, h)[1] : h.z + 1.05;
    const z0 = far ? edge(h, far)[0] : h.z - 1.05;
    boxes.set(h, [h.x - hw, h.x + hw, z0, z1]);
  }
  // The plan's plots by the cell they stand on; what is past the grid's edges is the outskirts'.
  const plan = townPlan();
  const mine = new Map<HouseAt, number[]>();
  const grown: (Unit | undefined)[] = [];
  const beyond: number[] = [];
  plan.plots.forEach((q, id) => {
    const h = at(Math.floor((-q.z - 6.5) / 2.5 + 0.5), Math.floor((q.x - 0.4) / 2.3 + 6));
    if (h && !keeps(h)) mine.set(h, [...(mine.get(h) ?? []), id]);
    else beyond.push(id);
  });
  /** The house on a plot: drawn again until it is unlike the last one down the column and, unless they are one terrace, its neighbours. */
  const grow = (id: number, last: Unit | null): Unit => {
    const q = plan.plots[id]!;
    const beside = q.joins.filter((j) => j >= 0 && !(q.terrace && plan.plots[j]!.run === q.run)).map((j) => grown[j]).filter((u) => !!u);
    let u = onPlot(q, id, 0);
    for (let t = 1; t < 400 && ((last && alike(last, u)) || (t < 60 && beside.some((b) => alike(b, u)))); t++) u = onPlot(q, id, t);
    u.stacks = stacksFor(u);
    grown[id] = u;
    return u;
  };
  // Then its houses, down each column, each drawn again until it is unlike the one before it.
  for (let col = 0; col < 12; col++) {
    let last: Unit | null = null;
    for (let row = 0; row < 25; row++) {
      const h = at(row, col);
      if (!h) continue;
      if (!keeps(h)) {
        h.units = (mine.get(h) ?? []).sort((a, b) => plan.plots[b]!.z - plan.plots[a]!.z).map((id) => (last = grow(id, last)));
        h.top = h.units.length ? Math.max(...h.units.map((u) => u.eaves)) : STREET_LEVEL;
        continue;
      }
      const lane = LANE_WALLS.includes(h.i);
      const [x0, x1, z0, z1] = boxes.get(h)!;
      const L = z1 - z0;
      let n = pick(h.i, 910) < 0.36 ? 1 : pick(h.i, 911) < 0.12 ? 3 : 2;
      if (lane) n = [125, 135].includes(h.i) ? 1 : 2;
      n = Math.max(1, Math.min(n, Math.floor(L / 0.74)));
      // The plots' shares of the cell, uneven.
      const share = Array.from({ length: n }, (_, k) => (lane ? 1 : mix(0.7, 1.35, pick(h.i, 920 + k))));
      const sum = share.reduce((a, b) => a + b, 0);
      const units: Unit[] = [];
      let z = z1;
      for (let k = 0; k < n; k++) {
        const len = (L * share[k]!) / sum;
        // A house's face stands a little forward or back of the next one's, never past the cell's own box.
        const back = lane ? 0 : 0.09 * pick(h.i, 930 + k);
        const back2 = lane ? 0 : 0.09 * pick(h.i, 940 + k);
        const box: [number, number, number, number] = [x0 + back, x1 - back2, z - len + (k < n - 1 ? 0.002 : 0), z - (k > 0 ? 0.002 : 0)];
        // The two lane houses the kit's fronts stand for keep the kit's own walls: brick on the right, ashlar on the left.
        const kit = h.i === 125 ? { kind: "brick" as const, color: lin(0x8f5340) } : h.i === 135 ? { kind: "ashlar" as const, color: lin(0xa8916c) } : null;
        const grow = (t: number): Unit => {
          const q = draw(h.i, k, box, t, lane, row);
          if (kit) q.wall = { ...kit, band: 0, bandColor: [1, 1, 1] };
          return q;
        };
        let u: Unit = grow(0);
        for (let t = 1; last && t < 400 && alike(last, u); t++) u = grow(t);
        u.stacks = stacksFor(u);
        units.push(u);
        last = u;
        z -= len;
      }
      h.units = units;
      h.top = Math.max(...units.map((u) => u.eaves));
      if (!lane) Object.assign(h, { type: 0 as const, turn: 0, w: 1.55, sx: (x1 - x0) / 1.55, sy: 1, sz: L / 1.55, x: (x0 + x1) / 2, z: (z0 + z1) / 2, lower: 0 });
    }
  }
  off = beyond.map((id) => grow(id, null));
  plan.plots.forEach((q, id) => {
    const u = grown[id]!;
    u.next = q.joins.map((j) => (j >= 0 ? ridgeOf(grown[j]!) : null)) as [number | null, number | null];
  });
  // What stands against each end of the lane's.
  for (const list of columns(houses.filter(keeps)))
    list.forEach((u, q) => {
      const n = list[q + 1];
      if (n && u.z0 - n.z1 < 0.02) {
        u.next[0] = ridgeOf(n);
        n.next[1] = ridgeOf(u);
      }
    });
}
/** The town past the old grid's edges, so no street ends in a field: the plan's houses that no cell holds (growTown grew them). */
export const outskirts = (): Unit[] => off;
/** What stands on the plan's streets apart from its plots: the lane's kept houses, each its own box, and the landing house. */
export function townFeet(houses: readonly HouseAt[]): Box2[] {
  const box = (x0: number, x1: number, z0: number, z1: number): Box2 => ({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, hx: (x1 - x0) / 2, hz: (z1 - z0) / 2, turn: 0 });
  const land = landingUnit();
  return [
    ...houses.filter((h) => h.stand && h.units && keeps(h)).map((h) => ({ x: h.x, z: h.z, hx: (h.type === 2 ? 0.35 : 0.5) * h.w * h.sx, hz: 0.5 * h.w * h.sz, turn: 0 })),
    box(land.x0, land.x1, land.z0, land.z1),
  ];
}
/** The town's houses down each column, near to far. */
export function columns(houses: readonly HouseAt[]): Unit[][] {
  const out: Unit[][] = Array.from({ length: 12 }, () => []);
  for (const h of houses) if (h.stand && h.units) out[h.col]!.push(...h.units);
  return out;
}

// ---- building ----

/** The fabric's parts (aP.y), read by its shader. */
export const PART = { wall: 0, stone: 1, paint: 2, stack: 3, clay: 4, iron: 5, leaf: 6, lead: 7, reveal: 8 } as const;
/** What the panes' shader draws in an opening beside the six window kinds. */
export const PANE = { door: 6, pend: 7, attic: 8, clock: 9 } as const;

/** A growing mesh: flat arrays, every vertex with its own face place (aF), its piece (aP) and two colours (aC, aD). */
export class Mesh {
  pos: number[] = [];
  nor: number[] = [];
  f: number[] = [];
  p: number[] = [];
  c: number[] = [];
  d: number[] = [];
  idx: number[] = [];
  /** A flat polygon (its corners in order, seen from its front), its face places, one piece and colours. `s`: a share per corner (aD's alpha). */
  poly(pts: readonly V[], n: V, f: readonly (readonly number[])[], p: readonly number[], c: C3, d: C3 = [1, 1, 1], s?: readonly number[], c4 = 1): void {
    // Wound to face its normal, whichever way its corners were given.
    const [A, B, C] = [pts[0]!, pts[1]!, pts[2]!];
    const x = cross(sub(B, A), sub(C, A));
    const back = x[0] * n[0] + x[1] * n[1] + x[2] * n[2] < 0;
    const b = this.pos.length / 3;
    pts.forEach((q, i) => {
      this.pos.push(...q);
      this.nor.push(...n);
      this.f.push(f[i]![0]!, f[i]![1]!, f[i]![2]!, f[i]![3]!);
      this.p.push(p[0]!, p[1]!, p[2] ?? 0, p[3] ?? 0);
      this.c.push(c[0], c[1], c[2], c4);
      this.d.push(d[0], d[1], d[2], s?.[i] ?? 0);
    });
    for (let i = 1; i + 1 < pts.length; i++) back ? this.idx.push(b, b + i + 1, b + i) : this.idx.push(b, b + i, b + i + 1);
  }
  /** A flat piece wound to face `face` but lit as if it faced `n`. */
  leafy(pts: readonly V[], face: V, n: V, p: readonly number[], c: C3): void {
    const b = this.nor.length;
    this.poly(pts, face, pts.map(() => [0, 0, 1, 1]), p, c);
    for (let i = b; i < this.nor.length; i += 3) [this.nor[i], this.nor[i + 1], this.nor[i + 2]] = n;
  }
  /** Turns every vertex from `from` on about an upright line at (cx, cz). */
  turn(from: number, a: number, cx: number, cz: number): void {
    const [c, s] = [Math.cos(a), Math.sin(a)];
    for (const [q, ox, oz] of [[this.pos, cx, cz], [this.nor, 0, 0]] as const)
      for (let i = from; i < q.length; i += 3) {
        const [x, z] = [q[i]! - ox, q[i + 2]! - oz];
        q[i] = ox + x * c + z * s;
        q[i + 2] = oz - x * s + z * c;
      }
  }
  geometry(THREE: typeof T): T.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("normal", new THREE.BufferAttribute(Int8Array.from(this.nor, (v) => Math.round(v * 127)), 3, true));
    g.setAttribute("aF", new THREE.Float32BufferAttribute(this.f, 4));
    g.setAttribute("aP", new THREE.Float32BufferAttribute(this.p, 4));
    const col = (a: number[]): T.BufferAttribute => new THREE.BufferAttribute(Uint8Array.from(a, (v) => Math.round(Math.min(Math.max(v, 0), 1) ** 0.5 * 255)), 4, true);
    g.setAttribute("aC", col(this.c));
    g.setAttribute("aD", col(this.d));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}
export type Out = { fabric: Mesh; roof: Mesh; pane: Mesh };

export const add = (a: V, b: V, k = 1): V => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (a: V): V => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const UP: V = [0, 1, 0];

/** A wall's plane: its foot's left end seen from outside, the way along it, the way out of it. A point (u, y, d) is u along, y up, d out. */
export type Face = { o: V; t: V; n: V; W: number };
export const on = (f: Face, u: number, y: number, d = 0): V => [f.o[0] + f.t[0] * u + f.n[0] * d, y, f.o[2] + f.t[2] * u + f.n[2] * d];
/** The four faces of a box: 0 +x, 1 -x, 2 +z, 3 -z. */
export function faceOf(x0: number, x1: number, z0: number, z1: number, k: number): Face {
  if (k === 0) return { o: [x1, 0, z1], t: [0, 0, -1], n: [1, 0, 0], W: z1 - z0 };
  if (k === 1) return { o: [x0, 0, z0], t: [0, 0, 1], n: [-1, 0, 0], W: z1 - z0 };
  if (k === 2) return { o: [x0, 0, z1], t: [1, 0, 0], n: [0, 0, 1], W: x1 - x0 };
  return { o: [x1, 0, z0], t: [-1, 0, 0], n: [0, 0, -1], W: x1 - x0 };
}

/** A box standing out of a face from (u0, y0) to (u1, y1), d0 to d1 out: its front, top, foot and ends (its back is in the wall). */
export function boss(m: Mesh, f: Face, u0: number, u1: number, y0: number, y1: number, d0: number, d1: number, p: number[], c: C3, under = true, d: C3 = c): void {
  const A = (u: number, y: number, k: number): V => on(f, u, y, k);
  const uv = (a: number, b: number, w: number, h: number): number[][] => [[a, b, w, h], [a + w, b, w, h], [a + w, b + h, w, h], [a, b + h, w, h]];
  const w = u1 - u0;
  const h = y1 - y0;
  const e = d1 - d0;
  m.poly([A(u0, y0, d1), A(u1, y0, d1), A(u1, y1, d1), A(u0, y1, d1)], f.n, uv(u0, y0, w, h), p, c, d);
  m.poly([A(u0, y1, d1), A(u1, y1, d1), A(u1, y1, d0), A(u0, y1, d0)], UP, uv(u0, y1, w, e), p, c, d);
  if (under) m.poly([A(u0, y0, d0), A(u1, y0, d0), A(u1, y0, d1), A(u0, y0, d1)], [0, -1, 0], uv(u0, y0, w, e), p, c, d);
  m.poly([A(u1, y0, d1), A(u1, y0, d0), A(u1, y1, d0), A(u1, y1, d1)], f.t, uv(u1, y0, e, h), p, c, d);
  m.poly([A(u0, y0, d0), A(u0, y0, d1), A(u0, y1, d1), A(u0, y1, d0)], [-f.t[0], 0, -f.t[2]], uv(u0, y0, e, h), p, c, d);
}

/** An opening in a wall: [u, u] across, [y, y] up, what fills it, how far its head arches (of its half width), how deep it is set. */
export type Hole = { u0: number; u1: number; y0: number; y1: number; arch: number; deep: number; fill: number | "blocked"; door?: boolean; paint?: C3; plain?: boolean };

/** The wall of a face from y0 to y1 with its openings cut through it, their reveals, panes, sills and heads. */
export function wallFace(o: Out, u: Unit, f: Face, y0: number, y1: number, holes: Hole[], party: number): void {
  const m = o.fabric;
  const kind = WALLS.indexOf(u.wall.kind);
  const P = [u.seed, PART.wall, kind + party * 8, u.wall.band];
  const Wp = f.W;
  const H = u.eaves - u.ground;
  const F = (a: number, y: number): number[] => [a, y - u.ground, Wp, H];
  const eps = 0.0004;
  const quad = (a: number, b: number, ya: number, yb: number, s = 0): void => {
    if (b - a < 1e-4 || yb - ya < 1e-4) return;
    const [A, B, Y, Z] = [Math.max(a - eps, 0), Math.min(b + eps, Wp), ya - eps, yb];
    m.poly([on(f, A, Y), on(f, B, Y), on(f, B, Z), on(f, A, Z)], f.n, [F(A, Y), F(B, Y), F(B, Z), F(A, Z)], P, u.wall.color, u.wall.bandColor, [0, 0, s, s]);
  };
  const ys = [...new Set([y0, y1, ...holes.flatMap((h) => [h.y0, h.y1])])].filter((y) => y >= y0 && y <= y1).sort((a, b) => a - b);
  for (let k = 0; k + 1 < ys.length; k++) {
    const [ya, yb] = [ys[k]!, ys[k + 1]!];
    const inBand = holes.filter((h) => h.y0 <= ya + 1e-6 && h.y1 >= yb - 1e-6).sort((a, b) => a.u0 - b.u0);
    // Below a sill the wall is stained: the strip under each opening carries it, from its top down.
    const under = holes.filter((h) => Math.abs(h.y0 - yb) < 1e-6 && !h.door);
    const cuts = [...inBand, ...under].sort((a, b) => a.u0 - b.u0);
    let a = 0;
    for (const h of cuts) {
      quad(a, h.u0, ya, yb);
      if (under.includes(h)) quad(Math.max(h.u0, a), h.u1, ya, yb, 1);
      a = Math.max(a, h.u1);
    }
    quad(a, Wp, ya, yb);
  }
  const stone = u.wall.kind === "ashlar" || u.wall.kind === "rubble" ? u.wall.color.map((v) => Math.min(v * 1.12, 1)) as unknown as C3 : u.win.surround === 2 ? lin(0xa89e8a) : lin(0x9c9484);
  for (const h of holes) {
    const w = h.u1 - h.u0;
    const ht = h.y1 - h.y0;
    const e = h.deep;
    const RP = [u.seed, PART.reveal, kind, 0];
    // The arched head: the wall's stone above the arc, in the wall's own plane, and the arc's own underside.
    const arc: [number, number][] = [];
    const rise = h.arch * (w / 2);
    if (h.arch > 0) {
      for (let q = 0; q <= 8; q++) {
        const x = -1 + q / 4;
        // A circle's arc through both springings and the crown.
        const R = (w * w) / (8 * rise) + rise / 2;
        arc.push([h.u0 + ((x + 1) * w) / 2, h.y1 - R + Math.sqrt(Math.max(R * R - (x * w * 0.5) ** 2, 0))]);
      }
      for (let q = 0; q < 8; q++) {
        const [p, r] = [arc[q]!, arc[q + 1]!];
        m.poly([on(f, p[0], p[1]), on(f, r[0], r[1]), on(f, r[0], h.y1), on(f, p[0], h.y1)], f.n, [F(...p), F(...r), F(r[0], h.y1), F(p[0], h.y1)], P, u.wall.color, u.wall.bandColor);
        const mid = (p[0] + r[0]) / 2 - (h.u0 + h.u1) / 2;
        const nn = unit([-f.t[0] * mid, -w * 0.7, -f.t[2] * mid]);
        m.poly([on(f, p[0], p[1], -e), on(f, r[0], r[1], -e), on(f, r[0], r[1]), on(f, p[0], p[1])], nn, [F(...p), F(...r), F(...r), F(...p)], RP, u.wall.color, u.wall.bandColor);
      }
    }
    const spring = h.arch > 0 ? arc[0]![1] : h.y1;
    const rq = (a: V, b: V, c: V, d: V, n: V): void => m.poly([a, b, c, d], n, [[0, 0, e, ht], [e, 0, e, ht], [e, ht, e, ht], [0, ht, e, ht]], RP, u.wall.color, u.wall.bandColor);
    rq(on(f, h.u0, h.y0), on(f, h.u0, h.y0, -e), on(f, h.u0, spring, -e), on(f, h.u0, spring), f.t);
    rq(on(f, h.u1, h.y0, -e), on(f, h.u1, h.y0), on(f, h.u1, spring), on(f, h.u1, spring, -e), [-f.t[0], 0, -f.t[2]]);
    if (h.arch === 0) rq(on(f, h.u0, h.y1, -e), on(f, h.u1, h.y1, -e), on(f, h.u1, h.y1), on(f, h.u0, h.y1), [0, -1, 0]);
    rq(on(f, h.u0, h.y0), on(f, h.u1, h.y0), on(f, h.u1, h.y0, -e), on(f, h.u0, h.y0, -e), UP);
    fillHole(o, u, f, h, -e, stone);
  }
}

/** What fills an opening `d` out of the wall (behind it when negative), and the stone or wood round it. */
export function fillHole(o: Out, u: Unit, f: Face, h: Hole, d: number, stone: C3): void {
  const m = o.fabric;
  const w = h.u1 - h.u0;
  const ht = h.y1 - h.y0;
  const q = Math.round((f.o[0] + f.t[0] * h.u0) * 512) * 31 + Math.round((f.o[2] + f.t[2] * h.u0) * 512) * 17 + Math.round(h.y0 * 512) * 7;
  const s = pick(q, 3);
  const pts: V[] = [on(f, h.u0, h.y0, d), on(f, h.u1, h.y0, d), on(f, h.u1, h.y1, d), on(f, h.u0, h.y1, d)];
  if (h.fill === "blocked") {
    // Bricked up long ago, in whatever was to hand.
    const kind = s < 0.5 ? 0 : 2;
    m.poly(pts, f.n, [[h.u0, h.y0 - u.ground, 0, 9], [h.u1, h.y0 - u.ground, 0, 9], [h.u1, h.y1 - u.ground, 0, 9], [h.u0, h.y1 - u.ground, 0, 9]], [s, PART.wall, kind, 0], kind === 0 ? lin(0x8c5a48) : lin(0x8f8676), [1, 1, 1]);
  } else {
    // Who lives behind it: most rooms are dark; a lit one has its own lamp, and its curtains are drawn as they happen to be. A house is
    // a home or it is not: some show two lit rooms, most none.
    const home = pick(u.i * 8 + u.k, 61);
    const share = home < 0.45 ? 0 : home < 0.85 ? 0.11 : 0.26;
    const lit = h.fill < 6 && s < share ? 0.35 + 0.65 * pick(q, 5) ** 1.6 : h.fill === PANE.attic && s < 0.05 ? 0.4 : 0;
    const lamp = pick(q, 6);
    const glow = lamp < 0.5 ? lin(0xffa552) : lamp < 0.8 ? lin(0xffc27c) : lamp < 0.93 ? lin(0xffddb0) : lin(0xb9cdf0);
    o.pane.poly(pts, f.n, [[0, 0, w, ht], [1, 0, w, ht], [1, 1, w, ht], [0, 1, w, ht]], [s, h.fill, pick(q, 7), h.arch], h.paint ?? u.win.paint, glow, [lit, lit, lit, lit]);
  }
  if (h.plain) return;
  const near = u.detail === 2;
  const SP = [s, PART.stone, 0, 0];
  if (!h.door) {
    // The sill: a stone, a little proud, some worn or cracked down to a stub.
    const out = near ? mix(0.014, 0.026, s) : 0.016;
    boss(m, f, h.u0 - 0.014, h.u1 + 0.014, h.y0 - 0.0125, h.y0 + 0.002, Math.min(d, 0), out, SP, stone.map((v) => v * 0.62) as unknown as C3, near);
  }
  if (u.win.surround > 0 && h.arch === 0) {
    // A lintel over it, or stone all round it.
    boss(m, f, h.u0 - 0.026, h.u1 + 0.026, h.y1, h.y1 + (u.win.surround === 1 ? 0.03 : 0.036), 0, 0.005, SP, stone, near);
    if (u.win.surround === 2 && near)
      for (const [a, b] of [[h.u0 - 0.024, h.u0], [h.u1, h.u1 + 0.024]] as const) m.poly([on(f, a, h.y0, 0.003), on(f, b, h.y0, 0.003), on(f, b, h.y1, 0.003), on(f, a, h.y1, 0.003)], f.n, [[a, h.y0, b - a, ht], [b, h.y0, b - a, ht], [b, h.y1, b - a, ht], [a, h.y1, b - a, ht]], SP, stone, stone);
  }
}

/** A house's own openings on one face: its columns down its storeys, with the odd one out (a blocked one, a stair's half way up). */
function openings(u: Unit, f: Face, k: number, y0: number, y1: number, doors: readonly { u: number; kind: number; half: number }[] | null, side: boolean): Hole[] {
  const r = (q: number, p = 0): number => pick(u.i * 32 + u.k * 4 + k, 300 + q, p);
  const out: Hole[] = [];
  const deep = u.wall.kind === "rubble" || u.wall.kind === "ashlar" ? 0.04 : u.wall.kind === "boards" ? 0.012 : 0.027;
  const style = WINDOWS.indexOf(u.win.kind);
  const cols = side ? (f.W < 0.8 ? 1 : r(0) < 0.5 ? 1 : 2) : Math.max(1, Math.min(u.win.cols, Math.floor((f.W - 0.08) / (u.win.w + 0.1))));
  const pitch = f.W / cols;
  // The columns are not on a ruler: each stands a hand off its place, and the whole front leans to one side of its wall.
  const lean = (r(1) - 0.5) * Math.min(pitch - u.win.w - 0.08, 0.16);
  const place = Array.from({ length: cols }, (_, c) => pitch * (c + 0.5) + lean + (r(2, c) - 0.5) * 0.05);
  const stair = !side && cols > 2 && r(3) < 0.35 ? 1 + Math.floor(r(4) * (cols - 2)) : -1;
  for (let s = 0; s < u.floors; s++) {
    const foot = u.ground + s * u.storey;
    // Rooms get lower up the house.
    const small = 1 - 0.09 * s;
    const h = u.win.h * small;
    for (let c = 0; c < cols; c++) {
      let mid = place[c]!;
      let y = foot + u.storey * 0.56 - h * 0.42;
      const pickd = r(5, s * 8 + c);
      if (side && r(6, s * 8 + c) < 0.55) continue;
      if (!side && pickd < 0.03) continue;
      let w = u.win.w * (side ? 0.92 : 1);
      if (s === 0) {
        if (doors) continue;
        if (side && pickd < 0.7) continue;
        const main = Math.floor(r(7) * cols);
        if (!side && c === main) {
          // The front door, its head at about two metres.
          out.push({ u0: mid - 0.1, u1: mid + 0.1, y0: foot + 0.03, y1: foot + 0.45, arch: u.win.arch > 0.3 ? 0.6 : 0, deep: 0.045, fill: PANE.door, door: true, paint: lin([0x26302c, 0x5a241e, 0x1d3040, 0x3b2c20, 0x44584a, 0x6b6a60][Math.floor(r(8) * 6)]!) });
          continue;
        }
        y = foot + 0.15;
      }
      if (c === stair && s > 0) y -= u.storey * 0.42;
      if (u.win.kind === "cottage" && s > 0 && r(9, s) < 0.2) w *= 0.62;
      mid = Math.min(Math.max(mid, w / 2 + 0.05), f.W - w / 2 - 0.05);
      const hole: Hole = { u0: mid - w / 2, u1: mid + w / 2, y0: y, y1: y + h, arch: u.win.arch, deep, fill: pickd > 0.955 ? "blocked" : style };
      if (hole.y0 < y0 + 0.02 || hole.y1 > y1 - 0.045) continue;
      out.push(hole);
    }
  }
  if (doors)
    for (const d of doors) {
      if (d.u < 0 || d.u > f.W) continue;
      const g = u.ground;
      const w = d.kind === 0 ? 0.1 : d.kind === 1 ? 0.17 : u.win.w / 2;
      if (d.kind <= 1) out.push({ u0: d.u - w, u1: d.u + w, y0: g + (d.kind === 0 ? 0.035 : -0.04), y1: g + 0.45, arch: d.kind === 1 ? 0.35 : 0, deep: d.kind === 1 ? 0.05 : 0.04, fill: d.kind === 0 ? PANE.door : PANE.pend, door: true, paint: lin([0x26302c, 0x5a241e, 0x1d3040, 0x44584a][Math.floor(r(8, Math.round(d.u * 9)) * 4)]!) });
      else out.push({ u0: d.u - w, u1: d.u + w, y0: g + 0.15, y1: g + 0.15 + Math.min(u.win.h, 0.28), arch: 0, deep, fill: d.kind === 3 ? "blocked" : style });
    }
  // Two openings never touch: the later one gives way.
  return out.filter((a, i) => !out.slice(0, i).some((b) => a.u0 < b.u1 + 0.02 && a.u1 > b.u0 - 0.02 && a.y0 < b.y1 + 0.05 && a.y1 > b.y0 - 0.05));
}

// ---- roofs ----

/** A roof's slope: a flat quad or triangle, its corners' places on the slope [along the eave, up from the eave], cut into strips that sag. */
export function slope(o: Out, u: Unit, pts: V[], cover: Cover, color: C3, sagAt: (p: V) => number, strips: number, seed = u.seed): void {
  const n = unit(cross(sub(pts[1]!, pts[0]!), sub(pts[pts.length - 1]!, pts[0]!)));
  const e = unit([n[2], 0, -n[0]]);
  const up = cross(n, e);
  const o0 = pts[0]!;
  const len = Math.max(...pts.map((p) => (p[1] - o0[1]) / Math.max(up[1], 1e-3)));
  const F = (p: V): number[] => {
    const d = sub(p, o0);
    return [p[0] * e[0] + p[2] * e[2], d[0] * up[0] + d[1] * up[1] + d[2] * up[2], n[0] * 0.5 + n[2], len];
  };
  const P = [seed, COVERS.indexOf(cover), u.roof.sag, 0];
  const at = (a: V, b: V, k: number): V => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)];
  const low = (p: V): V => [p[0], p[1] - sagAt(p), p[2]];
  if (pts.length === 3) {
    o.roof.poly(pts.map(low), n, pts.map(F), P, color);
    return;
  }
  const [a, b, c, d] = pts as [V, V, V, V];
  for (let k = 0; k < strips; k++) {
    const q = [at(a, b, k / strips), at(a, b, (k + 1) / strips), at(d, c, (k + 1) / strips), at(d, c, k / strips)];
    o.roof.poly(q.map(low), n, q.map(F), P, color);
  }
}

/** A house's roof over the box [x0, x1] by [z0, z1] at height y: its slopes, its edges, its ridge, and the gables under it. */
export function roofOf(o: Out, u: Unit, box: [number, number, number, number], y: number, holes: Hole[] | null): void {
  const { kind, rise, cover, color, over } = u.roof;
  const [x0, x1, z0, z1] = box;
  const alongZ = u.roof.axis === "z";
  // A place in the roof's own frame: p across the ridge, q along it.
  const hp = (alongZ ? x1 - x0 : z1 - z0) / 2;
  const hq = (alongZ ? z1 - z0 : x1 - x0) / 2;
  const [cx, cz] = [(x0 + x1) / 2, (z0 + z1) / 2];
  const at = (p: number, h: number, q: number): V => (alongZ ? [cx + p, y + h, cz + q] : [cx - q, y + h, cz + p]);
  const m = o.fabric;
  const thick = cover === "slate" ? 0.018 : 0.026;
  const party = u.next.map((n) => n !== null) as [boolean, boolean];
  // The overhang at each end (along the ridge): none over a neighbour.
  const endOver = (s: number): number => (alongZ && party[s < 0 ? 0 : 1] ? 0.004 : u.wall.kind === "ashlar" ? 0.006 : over * 0.7);
  const q0 = -hq - endOver(-1);
  const q1 = hq + endOver(1);
  const sag = u.roof.sag;
  const sagAt = (p: V): number => {
    const q = alongZ ? (p[2] - cz) / hq : (p[0] - cx) / hq;
    const h = Math.min(Math.max((p[1] - y) / rise, 0), 1);
    return sag * h * Math.max(1 - q * q, 0) * (1 + 0.35 * Math.sin(q * 7 + u.seed * 40));
  };
  const strips = u.detail === 2 ? 8 : u.detail === 1 ? 4 : 2;
  const wallP = [u.seed, PART.wall, WALLS.indexOf(u.wall.kind) + 16, u.wall.band];
  /** A gable's wall: its outline over the eaves, at the end q. */
  const gable = (s: number, outline: [number, number][]): void => {
    const pts = (s > 0 ? outline : [...outline].reverse()).map(([p, h]) => at(alongZ ? p : p, h, s * hq));
    const n: V = alongZ ? [0, 0, s] : [-s, 0, 0];
    // Its corners run round it as seen from outside.
    const c = cross(sub(pts[1]!, pts[0]!), sub(pts[2]!, pts[0]!));
    const q = c[0] * n[0] + c[2] * n[2] > 0 ? pts : [...pts].reverse();
    const uOf = (p: V): number => (alongZ ? (p[0] - x0) * s + (s < 0 ? x1 - x0 : 0) : (p[2] - z0) * s + (s < 0 ? z1 - z0 : 0));
    m.poly(q, n, q.map((p) => [uOf(p), p[1] - u.ground, 2 * hp, u.eaves - u.ground]), wallP, u.wall.color, u.wall.bandColor);
  };
  const eaveEdge = (a: V, b: V, n: V): void => {
    // The slates' ends over the gutter and the boards under them.
    const dn = (p: V, k: number): V => [p[0], p[1] - k, p[2]];
    o.roof.poly([dn(a, thick), dn(b, thick), b, a], n, [[0, 0, 0, 9], [1, 0, 0, 9], [1, thick, 0, 9], [0, thick, 0, 9]], [u.seed, COVERS.indexOf(cover), 0, 1], color);
    const back = (p: V): V => add(dn(p, thick), n, -over - 0.004);
    m.poly([back(a), back(b), dn(b, thick), dn(a, thick)], [0, -1, 0], [[0, 0, 1, 1], [1, 0, 1, 1], [1, 1, 1, 1], [0, 1, 1, 1]], [u.seed, PART.paint, 0, 0], lin(0x4a443c));
  };
  const verge = (s: number, line: [number, number][]): void => {
    // The end of the slates along a gable: a board, or a stone cope on a stone house.
    if (alongZ && party[s < 0 ? 0 : 1]) return;
    const q = s < 0 ? q0 : q1;
    const n: V = alongZ ? [0, 0, s] : [-s, 0, 0];
    const cope = u.wall.kind === "ashlar" || u.wall.kind === "rubble";
    const P = [u.seed, cope ? PART.stone : PART.paint, 0, 0];
    const c = cope ? (u.wall.color.map((v) => Math.min(v * 1.05, 1)) as unknown as C3) : lin(u.seed < 0.5 ? 0xb9b3a4 : 0x4a4038);
    for (let k = 0; k + 1 < line.length; k++) {
      const [a, b] = [line[k]!, line[k + 1]!];
      const t = cope ? 0.03 : 0.004;
      const A = [at(a[0], a[1] - 0.03, q), at(b[0], b[1] - 0.03, q), at(b[0], b[1] + t, q), at(a[0], a[1] + t, q)];
      const w = cross(sub(A[1]!, A[0]!), sub(A[2]!, A[0]!));
      const good = w[0] * n[0] + w[2] * n[2] > 0;
      const uv = [[0, 0, 0.3, 0.05], [0.3, 0, 0.3, 0.05], [0.3, 0.05, 0.3, 0.05], [0, 0.05, 0.3, 0.05]];
      m.poly(good ? A : [...A].reverse(), n, uv, P, c);
      if (cope) {
        const i = (p: V): V => add(p, n, -0.055);
        const T1 = [A[3]!, A[2]!, i(A[2]!), i(A[3]!)];
        const cr = cross(sub(T1[1]!, T1[0]!), sub(T1[2]!, T1[0]!));
        const nn = unit(cr[1] > 0 ? cr : [-cr[0], -cr[1], -cr[2]]);
        m.poly(cr[1] > 0 ? T1 : [...T1].reverse(), nn, uv, P, c);
        const B = [i(A[3]!), i(A[2]!), i(at(b[0], b[1] - 0.01, q)), i(at(a[0], a[1] - 0.01, q))];
        const w2 = cross(sub(B[1]!, B[0]!), sub(B[2]!, B[0]!));
        m.poly(w2[0] * -n[0] + w2[2] * -n[2] > 0 ? B : [...B].reverse(), [-n[0], 0, -n[2]], uv, P, c);
      }
    }
  };
  const ridge = (a: V, b: V, wide = 0.024, clay = cover !== "slate" || u.seed > 0.4): void => {
    const steps = Math.max(1, Math.round(Math.hypot(...sub(b, a)) / (u.detail === 2 ? 0.075 : 0.4)));
    const dir = unit(sub(b, a));
    const side = unit(cross(dir, UP));
    for (let k = 0; k < steps; k++) {
      // Each ridge tile is bedded by hand: a hair up or down from the next.
      const j = (pick(u.i * 64 + u.k, 500 + k) - 0.5) * (u.detail === 2 ? 0.007 : 0);
      const P0: V = [mix(a[0], b[0], k / steps), mix(a[1], b[1], k / steps), mix(a[2], b[2], k / steps)];
      const P1: V = [mix(a[0], b[0], (k + 1) / steps), mix(a[1], b[1], (k + 1) / steps), mix(a[2], b[2], (k + 1) / steps)];
      const [s0, s1] = [sagAt(P0), sagAt(P1)];
      const c: C3 = clay ? (cover === "slate" ? lin(0x7a4c3a) : color) : LEAD;
      const Q = (p: V, s: number, w: number, h: number): V => [p[0] + side[0] * w, p[1] - s + h + j, p[2] + side[2] * w];
      const ring: [number, number][] = [[-wide, -0.016], [-wide * 0.55, 0.012], [0, 0.02], [wide * 0.55, 0.012], [wide, -0.016]];
      for (let q = 0; q + 1 < ring.length; q++) {
        const [g, h] = [ring[q]!, ring[q + 1]!];
        const nn = unit([side[0] * -(h[1] - g[1]) * -1, h[0] - g[0], side[2] * (h[1] - g[1])]);
        const n: V = unit([-side[0] * (h[1] - g[1]), h[0] - g[0], -side[2] * (h[1] - g[1])]);
        void nn;
        const pts = [Q(P0, s0, g[0], g[1]), Q(P0, s0, h[0], h[1]), Q(P1, s1, h[0], h[1]), Q(P1, s1, g[0], g[1])];
        const cr = cross(sub(pts[1]!, pts[0]!), sub(pts[2]!, pts[0]!));
        const ok = cr[0] * n[0] + cr[1] * n[1] + cr[2] * n[2] > 0;
        m.poly(ok ? pts : [...pts].reverse(), n, [[0, 0, 1, 1], [0, 1, 1, 1], [1, 1, 1, 1], [1, 0, 1, 1]], [pick(u.i * 64 + u.k, 700 + k), clay ? PART.clay : PART.lead, 0, 0], c);
      }
    }
  };
  void holes;
  if (kind === "parapet") {
    // A front carried up past a low lead roof, with a coping: the town's Georgian faces.
    const ph = 0.14;
    const P = [u.seed, PART.wall, WALLS.indexOf(u.wall.kind) + 16, 0];
    const stone = [u.seed, PART.stone, 0, 0];
    const sc = lin(0xa89e8a);
    for (const k of [0, 1, 2, 3]) {
      if (k >= 2 && party[k === 3 ? 0 : 1]) continue;
      const f = faceOf(x0, x1, z0, z1, k);
      const F = (a: number, yy: number): number[] => [a, yy - u.ground, f.W, u.eaves - u.ground];
      m.poly([on(f, 0, y), on(f, f.W, y), on(f, f.W, y + ph), on(f, 0, y + ph)], f.n, [F(0, y), F(f.W, y), F(f.W, y + ph), F(0, y + ph)], P, u.wall.color, u.wall.bandColor);
      const nb: V = [-f.n[0], 0, -f.n[2]];
      m.poly([on(f, f.W, y, -0.05), on(f, 0, y, -0.05), on(f, 0, y + ph, -0.05), on(f, f.W, y + ph, -0.05)], nb, [F(0, y), F(f.W, y), F(f.W, y + ph), F(0, y + ph)], P, u.wall.color, u.wall.bandColor);
      boss(m, f, -0.012, f.W + 0.012, y + ph, y + ph + 0.022, -0.06, 0.016, stone, sc);
      if (k < 2) boss(m, f, 0, f.W, y - 0.035, y - 0.005, 0, 0.022, stone, sc);
    }
    const s = [at(-hp, 0.03, hq), at(-hp, 0.03, -hq), at(0, 0.09, -hq), at(0, 0.09, hq)] as V[];
    const t = [at(hp, 0.03, -hq), at(hp, 0.03, hq), at(0, 0.09, hq), at(0, 0.09, -hq)] as V[];
    for (const q of [s, t]) slope(o, u, wind(q), "lead", LEAD, () => 0, 1);
    return;
  }
  const flat = (pts: V[], strip = strips): void => slope(o, u, wind(pts), cover, color, sagAt, strip);
  const r0 = u.roof.off * hp;
  if (kind === "mansard") {
    const inn = Math.min(0.17, hp * 0.3);
    const bh = rise * 0.74;
    const oy = -over * 1.2;
    for (const s of [-1, 1]) {
      flat([at(s * (hp + over), oy, q0), at(s * (hp + over), oy, q1), at(s * (hp - inn), bh, q1), at(s * (hp - inn), bh, q0)]);
      flat([at(s * (hp - inn), bh, q0), at(s * (hp - inn), bh, q1), at(0, rise, q1), at(0, rise, q0)]);
      eaveEdge(...ordered(at(s * (hp + over), oy, q0), at(s * (hp + over), oy, q1), at(s, 0, 0), at(0, 0, 0)));
    }
    for (const s of [-1, 1]) {
      gable(s, [[-hp, 0], [hp, 0], [hp - inn, bh], [0, rise], [-(hp - inn), bh]]);
      verge(s, [[-hp - over, oy], [-(hp - inn), bh], [0, rise], [hp - inn, bh], [hp + over, oy]]);
    }
    ridge(at(0, rise, q0), at(0, rise, q1));
    return;
  }
  if (kind === "hipped") {
    const rl = Math.max(hq - hp * 0.95, 0.03);
    const k = over / hp;
    const e = hp + over;
    const E = hq + over;
    const oy = -rise * k;
    for (const s of [-1, 1]) {
      flat([at(s * e, oy, -E), at(s * e, oy, E), at(0, rise, rl), at(0, rise, -rl)]);
      flat([at(-e, oy, s * E), at(e, oy, s * E), at(0, rise, s * rl)]);
      eaveEdge(...ordered(at(s * e, oy, -E), at(s * e, oy, E), at(s, 0, 0), at(0, 0, 0)));
      eaveEdge(...ordered(at(-e, oy, s * E), at(e, oy, s * E), at(0, 0, s), at(0, 0, 0)));
      for (const w of [-1, 1]) ridge(at(0, rise, s * rl), at(w * e, oy, s * E), 0.016);
    }
    ridge(at(0, rise, -rl), at(0, rise, rl));
    return;
  }
  // A gable along the lane, a gable to the lane, or a half-hip: two slopes to a ridge that may stand off the middle.
  const half = kind === "half-hip" ? 0.56 : 1;
  const run = (hp - Math.abs(r0)) * 0.55;
  for (const s of [-1, 1]) {
    const side = hp - s * r0;
    const oy = (-over * rise) / side;
    const e = s * (hp + over);
    if (half === 1) flat([at(e, oy, q0), at(e, oy, q1), at(r0, rise, q1), at(r0, rise, q0)]);
    else {
      const x = r0 + (s * hp - r0) * (1 - half);
      flat([at(e, oy, q0), at(e, oy, q1), at(x, rise * half, q1), at(x, rise * half, q0)]);
      flat([at(x, rise * half, q0), at(x, rise * half, q1), at(r0, rise, q1 - run), at(r0, rise, q0 + run)]);
    }
    eaveEdge(...ordered(at(e, oy, q0), at(e, oy, q1), at(s, 0, 0), at(0, 0, 0)));
  }
  for (const s of [-1, 1]) {
    if (half === 1) {
      gable(s, [[-hp, 0], [hp, 0], [r0, rise]]);
      verge(s, [[-hp - over, (-over * rise) / (hp + r0)], [r0, rise], [hp + over, (-over * rise) / (hp - r0)]]);
    } else {
      const xl = r0 + (-hp - r0) * (1 - half);
      const xr = r0 + (hp - r0) * (1 - half);
      gable(s, [[-hp, 0], [hp, 0], [xr, rise * half], [xl, rise * half]]);
      verge(s, [[-hp - over, (-over * rise) / (hp + r0)], [xl, rise * half]]);
      verge(s, [[xr, rise * half], [hp + over, (-over * rise) / (hp - r0)]]);
      flat([at(xl, rise * half, s < 0 ? q0 : q1), at(xr, rise * half, s < 0 ? q0 : q1), at(r0, rise, s < 0 ? q0 + run : q1 - run)]);
    }
  }
  ridge(at(r0, rise, half === 1 ? q0 : q0 + run), at(r0, rise, half === 1 ? q1 : q1 - run));
}
/** Turns a roof polygon so that it faces up, its first edge kept as its lowest. */
export function wind(q: V[]): V[] {
  const c = cross(sub(q[1]!, q[0]!), sub(q[2]!, q[0]!));
  if (c[1] >= 0) return q;
  return q.length === 3 ? [q[1]!, q[0]!, q[2]!] : [q[1]!, q[0]!, q[3]!, q[2]!];
}
/** An eave's two ends in order as seen from outside, with the way out of it (from `mid` to `out`). */
function ordered(a: V, b: V, out: V, mid: V): [V, V, V] {
  const d = unit([out[0] - mid[0], 0, out[2] - mid[2]]);
  const t = sub(b, a);
  // Seen from outside with up up, left to right runs along up x out.
  const r = cross(UP, d);
  return t[0] * r[0] + t[2] * r[2] > 0 ? [a, b, d] : [b, a, d];
}

/** A tube of four sides with round normals along a line of points, `r` its radius (a downpipe, a gutter's bracket). */
export function tube(m: Mesh, pts: V[], r: number, c: C3, seed: number, part: number = PART.iron): void {
  for (let k = 0; k + 1 < pts.length; k++) {
    const [a, b] = [pts[k]!, pts[k + 1]!];
    const d = unit(sub(b, a));
    const s = unit(cross(d, Math.abs(d[1]) > 0.9 ? [1, 0, 0] : UP));
    const t = cross(d, s);
    for (let q = 0; q < 5; q++) {
      const [w, z] = [(q / 5) * Math.PI * 2, ((q + 1) / 5) * Math.PI * 2];
      const n0 = add([s[0] * Math.cos(w), s[1] * Math.cos(w), s[2] * Math.cos(w)], t, Math.sin(w));
      const n1 = add([s[0] * Math.cos(z), s[1] * Math.cos(z), s[2] * Math.cos(z)], t, Math.sin(z));
      const p = [add(a, n0, r), add(b, n0, r), add(b, n1, r), add(a, n1, r)];
      const mid = unit(add(n0, n1));
      const cr = cross(sub(p[1]!, p[0]!), sub(p[2]!, p[0]!));
      m.poly(cr[0] * mid[0] + cr[1] * mid[1] + cr[2] * mid[2] > 0 ? p : [...p].reverse(), mid, [[0, 0, 1, 1], [0, 1, 1, 1], [1, 1, 1, 1], [1, 0, 1, 1]], [seed, part, 0, 0], c);
    }
  }
}

/** A stack: its shaft (leaning a little), an oversailing course, its cap and its pots. */
function stackOf(o: Out, u: Unit, s: UnitStack): void {
  const m = o.fabric;
  const top = (y: number): [number, number] => [s.x + s.lean[0] * (y - s.y0), s.z + s.lean[1] * (y - s.y0)];
  const shaft = (y0: number, y1: number, g: number, part: number, c: C3, cap: boolean): void => {
    const [ax, az] = top(y0);
    const [bx, bz] = top(y1);
    const [hx, hz] = [s.hx + g, s.hz + g];
    for (let k = 0; k < 4; k++) {
      const f = faceOf(ax - hx, ax + hx, az - hz, az + hz, k);
      const h = faceOf(bx - hx, bx + hx, bz - hz, bz + hz, k);
      m.poly([on(f, 0, y0), on(f, f.W, y0), on(h, h.W, y1), on(h, 0, y1)], f.n, [[0, y0 - s.y0, f.W, s.y1 - s.y0], [f.W, y0 - s.y0, f.W, s.y1 - s.y0], [f.W, y1 - s.y0, f.W, s.y1 - s.y0], [0, y1 - s.y0, f.W, s.y1 - s.y0]], [u.seed, part, WALLS.indexOf(s.wall), 0], c);
    }
    if (cap) m.poly([[bx - hx, y1, bz + hz], [bx + hx, y1, bz + hz], [bx + hx, y1, bz - hz], [bx - hx, y1, bz - hz]], UP, [[0, 0, 1, 1], [1, 0, 1, 1], [1, 1, 1, 1], [0, 1, 1, 1]], [u.seed, PART.stone, 0, 0], lin(0x7d776a));
  };
  shaft(s.y0, s.y1, 0, PART.stack, s.color, false);
  if (u.detail > 0) shaft(s.y1 - 0.06, s.y1 - 0.035, 0.009, PART.stack, s.color, true);
  shaft(s.y1, s.y1 + 0.024, 0.014, PART.stone, lin(0x8b8474), true);
  const [bx, bz] = top(s.y1 + 0.024);
  const sides = u.detail === 2 ? 8 : 5;
  s.pots.forEach(([a, h, r], j) => {
    if (h <= 0) return;
    const [px, pz] = [bx + (s.alongZ ? 0 : a), bz + (s.alongZ ? a : 0)];
    const y = s.y1 + 0.02;
    const rings: [number, number][] = u.detail === 2 ? [[r * 1.15, 0], [r * 0.92, h * 0.8], [r * 1.12, h * 0.84], [r * 1.08, h]] : [[r * 1.1, 0], [r, h]];
    const c = [lin(0x9c5a3e), lin(0xb0835c), lin(0x6f4034), lin(0xa89c84)][Math.floor(pick(u.i * 16 + u.k * 4 + j, 480) * 4)]!;
    for (let q = 0; q < sides; q++) {
      const [w, z] = [(q / sides) * 2 * Math.PI, ((q + 1) / sides) * 2 * Math.PI];
      const n: V = [Math.cos((w + z) / 2), 0, Math.sin((w + z) / 2)];
      for (let k = 0; k + 1 < rings.length; k++) {
        const [A, B] = [rings[k]!, rings[k + 1]!];
        const at = (g: number, t: number, e: number): V => [px + Math.cos(t) * g, y + e, pz + Math.sin(t) * g];
        m.poly([at(A[0], z, A[1]), at(A[0], w, A[1]), at(B[0], w, B[1]), at(B[0], z, B[1])], n, [[0, A[1], 1, h], [1, A[1], 1, h], [1, B[1], 1, h], [0, B[1], 1, h]], [u.seed, PART.clay, 1, 0], c);
      }
    }
    // Its mouth, black with soot.
    const at = (t: number): V => [px + Math.cos(t) * r * 0.98, y + h - 0.006, pz + Math.sin(t) * r * 0.98];
    m.poly(Array.from({ length: sides }, (_, q) => at((-q / sides) * 2 * Math.PI)), UP, Array.from({ length: sides }, () => [0, 0, 1, 1]), [u.seed, PART.iron, 1, 0], [0.006, 0.006, 0.006]);
  });
}

/** A dormer out of a slope that faces `s` across the ridge, `q` along it: its front, its cheeks and a small roof of its own. */
function dormer(o: Out, u: Unit, s: number, q: number, shed: boolean): void {
  const { rise, kind } = u.roof;
  const hp = (u.x1 - u.x0) / 2;
  const cx = (u.x0 + u.x1) / 2;
  const w = mix(0.085, 0.12, pick(u.i * 8 + u.k, 440));
  const steep = kind === "mansard";
  const front = steep ? hp - 0.05 : hp * 0.66;
  const foot = steep ? u.eaves + 0.09 : u.eaves + rise * (1 - front / hp) - 0.02;
  const h = steep ? 0.27 : 0.26;
  const back = steep ? hp * 0.45 : hp * 0.12;
  const box: [number, number, number, number] = s > 0 ? [cx + back, cx + front, q - w, q + w] : [cx - front, cx - back, q - w, q + w];
  const clad = [u.seed, PART.lead, 0, 0];
  const cc = pick(u.i, 441) < 0.5 ? LEAD : u.roof.color;
  for (const k of [2, 3]) {
    const f = faceOf(...box, k);
    o.fabric.poly([on(f, 0, foot), on(f, f.W, foot), on(f, f.W, foot + h), on(f, 0, foot + h)], f.n, [[0, 0, f.W, h], [f.W, 0, f.W, h], [f.W, h, f.W, h], [0, h, f.W, h]], clad, cc);
  }
  const f = faceOf(...box, s > 0 ? 0 : 1);
  o.fabric.poly([on(f, 0, foot), on(f, f.W, foot), on(f, f.W, foot + h), on(f, 0, foot + h)], f.n, [[0, 0, f.W, h], [f.W, 0, f.W, h], [f.W, h, f.W, h], [0, h, f.W, h]], [u.seed, PART.paint, 0, 0], u.win.paint);
  fillHole(o, u, f, { u0: 0.022, u1: f.W - 0.022, y0: foot + 0.045, y1: foot + h - 0.02, arch: 0, deep: 0, fill: WINDOWS.indexOf(u.win.kind === "cottage" ? "casement" : u.win.kind), plain: true }, 0.002, u.win.paint);
  boss(o.fabric, f, 0.005, f.W - 0.005, foot + 0.028, foot + 0.045, 0, 0.014, [u.seed, PART.paint, 0, 0], u.win.paint);
  const e = 0.02;
  const y = foot + h;
  const X = (d: number): number => (s > 0 ? cx + d : cx - d);
  if (shed) {
    const a: V[] = [[X(front + e), y, q - w - e], [X(front + e), y, q + w + e], [X(back), y + 0.07, q + w + e], [X(back), y + 0.07, q - w - e]];
    slope(o, u, wind(a), "lead", LEAD, () => 0, 1);
    boss(o.fabric, f, -e, f.W + e, y - 0.014, y, 0, e, clad, LEAD);
  } else {
    const r = w * 0.8;
    for (const d of [-1, 1]) {
      const a: V[] = [[X(front + e), y - 0.01, q + d * (w + e)], [X(back), y - 0.01, q + d * (w + e)], [X(back), y + r, q], [X(front + e), y + r, q]];
      slope(o, u, wind(a), u.roof.cover, u.roof.color, () => 0, 1);
    }
    const tri: V[] = [on(f, -0.012, y - 0.004, 0.004), on(f, f.W + 0.012, y - 0.004, 0.004), on(f, f.W / 2, y + r - 0.006, 0.004)];
    o.fabric.poly(tri, f.n, [[0, 0, 1, 1], [1, 0, 1, 1], [0.5, 1, 1, 1]], [u.seed, PART.paint, 0, 0], u.win.paint);
  }
}

/** A window that stands out from its wall on brackets, three lights in a canted front, under a small lead roof. */
function oriel(o: Out, u: Unit, f: Face, mid: number, y0: number, h: number): void {
  const m = o.fabric;
  const [w, d, cant] = [mix(0.15, 0.19, pick(u.i, 460, u.k)), 0.115, 0.085];
  const wood = [u.seed, PART.paint, 0, 0];
  // Its plan, left to right as seen from the street.
  const plan: [number, number][] = [[mid - w - cant, 0], [mid - w, d], [mid + w, d], [mid + w + cant, 0]];
  const style = WINDOWS.indexOf(u.win.kind === "cottage" ? "casement" : u.win.kind);
  const at = (q: [number, number], y: number, k = 1): V => on(f, mid + (q[0] - mid) * k, y, q[1] * k);
  for (let k = 0; k < 3; k++) {
    const [a, b] = [plan[k]!, plan[k + 1]!];
    const t = unit(sub(at(b, 0), at(a, 0)));
    const n = unit(cross(t, UP));
    const out = n[0] * f.n[0] + n[2] * f.n[2] > 0 ? n : ([-n[0], 0, -n[2]] as V);
    const g: Face = { o: at(a, 0), t, n: out, W: Math.hypot(b[0] - a[0], b[1] - a[1]) };
    m.poly([on(g, 0, y0 - 0.09), on(g, g.W, y0 - 0.09), on(g, g.W, y0 + h + 0.03), on(g, 0, y0 + h + 0.03)], out, [[0, 0, g.W, h], [g.W, 0, g.W, h], [g.W, h, g.W, h], [0, h, g.W, h]], wood, u.win.paint);
    const e = k === 1 ? 0.018 : 0.014;
    if (k === 1) for (const q of [0, 1]) fillHole(o, u, g, { u0: q ? g.W / 2 + 0.008 : e, u1: q ? g.W - e : g.W / 2 - 0.008, y0, y1: y0 + h, arch: 0, deep: 0, fill: style, plain: true }, 0.002, u.win.paint);
    else fillHole(o, u, g, { u0: e, u1: g.W - e, y0, y1: y0 + h, arch: 0, deep: 0, fill: style, plain: true }, 0.002, u.win.paint);
    boss(m, g, -0.006, g.W + 0.006, y0 - 0.018, y0 - 0.002, 0, 0.013, wood, u.win.paint);
    boss(m, g, -0.008, g.W + 0.008, y0 + h + 0.026, y0 + h + 0.044, 0, 0.02, wood, u.win.paint);
    const lead = [at(a, y0 + h + 0.044, 1.1), at(b, y0 + h + 0.044, 1.1), on(f, mid + (b[0] - mid) * 0.7, y0 + h + 0.12, 0.002), on(f, mid + (a[0] - mid) * 0.7, y0 + h + 0.12, 0.002)];
    m.poly(lead, unit(add(out, UP, 1.1)), [[0, 0, 1, 1], [1, 0, 1, 1], [1, 1, 1, 1], [0, 1, 1, 1]], [u.seed, PART.lead, 0, 0], LEAD);
  }
  m.poly(plan.map((q) => at(q, y0 - 0.09)), [0, -1, 0], plan.map(() => [0, 0, 1, 1]), wood, u.win.paint);
  for (const q of [-1, 1]) boss(m, f, mid + q * w * 0.7 - 0.014, mid + q * w * 0.7 + 0.014, y0 - 0.17, y0 - 0.09, 0, 0.06, wood, lin(0x4a3d30));
}

/** Ivy up a wall: leaves in clumps, thick at the foot and thinning up runners. */
function ivy(o: Out, u: Unit, f: Face, y1: number, n: number): void {
  const m = o.fabric;
  const r = (q: number, p: number): number => pick(u.i * 64 + u.k * 8 + 5, 2000 + q, p);
  const c0 = r(0, 0) * f.W;
  for (let k = 0; k < n; k++) {
    const h = r(k, 1) ** 1.5;
    const y = u.ground + h * (y1 - u.ground) * 0.92;
    const wide = 0.42 * (1 - h) + 0.1;
    const uu = c0 + (r(k, 2) + r(k, 3) - 1) * wide * 1.6 + 0.1 * Math.sin(h * 9 + c0 * 7);
    if (uu < 0.01 || uu > f.W - 0.01) continue;
    const s = mix(0.012, 0.024, r(k, 4));
    const a = r(k, 5) * 6.28;
    const p = on(f, uu, y, mix(0.004, 0.03, r(k, 6) * (1 - h * 0.6)));
    const tilt = unit(add(add(f.n, UP, r(k, 7) * 0.9), f.t, (r(k, 8) - 0.5) * 0.9));
    const e = unit(cross(UP, tilt));
    const g = cross(tilt, e);
    const x = (w: number): V => add(add(p, e, Math.cos(a + w) * s), g, Math.sin(a + w) * s);
    const c = lin([0x37492a, 0x45572f, 0x2c3a24, 0x5a6334][Math.floor(r(k, 9) * 4)]!);
    m.poly([x(0), x(1.3), x(2.6), x(4.4)], tilt, [[0, 0, 1, 1], [1, 0, 1, 1], [1, 1, 1, 1], [0, 1, 1, 1]], [r(k, 9), PART.leaf, 0, 0], c);
  }
}

/** One whole house into the meshes, turned to its street. `lane`: its street face, when it stands on the lane. */
export function house(o: Out, u: Unit, lane: LaneFace | null): void {
  const from = [o.fabric, o.roof, o.pane].map((m) => m.pos.length);
  squareHouse(o, u, lane);
  if (u.turn) [o.fabric, o.roof, o.pane].forEach((m, k) => m.turn(from[k]!, u.turn!, ...middle(u)));
}
function squareHouse(o: Out, u: Unit, lane: LaneFace | null): void {
  const r = (q: number): number => pick(u.i * 8 + u.k, 200 + q);
  const m = o.fabric;
  const deepFoot = u.ground - (u.lane ? 0.16 : 1.05);
  const near = u.detail === 2;
  const box: [number, number, number, number] = [u.x0, u.x1, u.z0, u.z1];
  for (let k = 0; k < 4; k++) {
    const f = faceOf(...box, k);
    const side = k >= 2;
    const party = side ? u.next[k === 3 ? 0 : 1] : null;
    const isLane = !!lane && !side && Math.sign(f.n[0]) === lane.out;
    // On the lane the ground floor's openings are where the lane's props expect them (houses.ts laneFaces).
    const doors = isLane ? lane.bays.map((b) => ({ u: (b.z - f.o[2]) * f.t[2], kind: b.kind, half: b.half })) : null;
    let holes = openings(u, f, k, u.ground - 0.05, u.eaves, doors, side);
    // Against a neighbour nothing opens; over its ridge a small light may.
    if (party !== null) holes = holes.filter((h) => h.y0 > party + 0.06);
    // The annex stands against this face: only what clears its roof stays.
    if (u.annex && k === (u.annex.side > 0 ? 0 : 1)) holes = holes.filter((h) => h.y0 > u.annex!.eaves + 0.34);
    // One street front in five carries an oriel up its first or second floors, over the door's side or away from it.
    const bay = !side && !isLane && !u.annex && u.detail > 0 && u.floors > 1 && u.win.kind !== "cottage" && f.W > 0.75 && r(70) < 0.24;
    const bayAt = f.W * mix(0.36, 0.64, r(71));
    if (bay) {
      holes = holes.filter((h) => h.y1 < u.ground + u.storey * 0.98 || h.y0 > u.ground + u.storey * (r(72) < 0.4 && u.floors > 2 ? 3 : 2) - 0.02 || h.u1 < bayAt - 0.31 || h.u0 > bayAt + 0.31);
      for (let q = 1; q <= (r(72) < 0.4 && u.floors > 2 ? 2 : 1); q++) oriel(o, u, f, bayAt, u.ground + u.storey * (q + 0.32), Math.min(u.win.h, u.storey * 0.5));
    }
    // A bare side carries its history: a walled-up window, and an air grate or two.
    if (side && party === null && u.detail > 0) {
      if (!holes.length && u.floors > 1) holes.push({ u0: f.W * 0.5 - u.win.w / 2, u1: f.W * 0.5 + u.win.w / 2, y0: u.eaves - u.win.h - 0.16, y1: u.eaves - 0.16, arch: u.win.arch, deep: 0.02, fill: "blocked" });
      for (let q = 0; q < 2; q++) {
        const [a, y] = [mix(0.12, f.W - 0.12, pick(u.i, 480 + q, k)), u.ground + u.storey * (0.86 + q) - 0.02];
        if (y < u.eaves - 0.06 && holes.every((h) => a < h.u0 - 0.06 || a > h.u1 + 0.06 || y < h.y0 - 0.06 || y > h.y1 + 0.06)) boss(m, f, a - 0.026, a + 0.026, y - 0.018, y + 0.018, 0, 0.004, [u.seed, PART.iron, 0, 0], lin(q ? 0x6e5140 : 0x3a3b38));
      }
    }
    if (u.detail === 0) {
      wallFace(o, u, f, deepFoot, u.eaves, [], party !== null ? 1 : 0);
      for (const h of holes) if (h.fill !== "blocked") fillHole(o, u, f, { ...h, arch: 0, plain: true }, 0.004, u.win.paint);
    } else wallFace(o, u, f, deepFoot, u.eaves, holes, party !== null ? 1 : 0);
    if (!near) continue;
    if (!side) {
      const shut = u.win.shutters;
      for (const h of holes) {
        if (h.door || h.fill === "blocked") {
          if (h.fill === PANE.door) boss(m, f, h.u0 - 0.03, h.u1 + 0.03, u.ground - 0.05, u.ground + 0.032, -0.04, 0.03, [u.seed, PART.stone, 0, 0], lin(0x8d8676));
          continue;
        }
        const q = pick(Math.round(h.u0 * 997) + u.i, Math.round(h.y0 * 997), k);
        if (shut && h.arch === 0) {
          const sw = (h.u1 - h.u0) * 0.52;
          if (h.u0 > sw + 0.01 && f.W - h.u1 > sw + 0.01) {
            boss(m, f, h.u0 - sw - 0.004, h.u0 - 0.004, h.y0, h.y1, 0, 0.012, [q, PART.paint, 1, 0], shut);
            if (q > 0.1) boss(m, f, h.u1 + 0.004, h.u1 + sw + 0.004, h.y0 - (q < 0.2 ? 0.012 : 0), h.y1 - (q < 0.2 ? 0.012 : 0), 0, 0.012, [q, PART.paint, 1, 0], shut);
          }
        } else if (q > 0.86 && !u.lane) {
          // A window box, its plants let go a little.
          boss(m, f, h.u0 + 0.01, h.u1 - 0.01, h.y0 + 0.002, h.y0 + 0.036, 0.004, 0.044, [q, PART.paint, 0, 0], lin(0x5a4632));
          for (let g = 0; g < 26; g++) {
            const [a, b, c] = [pick(g, 31, u.i), pick(g, 32, u.i), pick(g, 33, Math.round(q * 999))];
            const s = 0.009 + 0.008 * b;
            const p = on(f, mix(h.u0 + 0.015, h.u1 - 0.015, a), h.y0 + 0.036 + 0.036 * c - 0.02 * (b > 0.7 ? 1 : 0), 0.02 + 0.032 * b);
            const n = unit(add(add(f.n, UP, c), f.t, a - 0.5));
            const e = unit(cross(UP, n));
            const w = cross(n, e);
            m.poly([add(p, e, -s), add(p, w, -s), add(p, e, s), add(p, w, s)], n, [[0, 0, 1, 1], [1, 0, 1, 1], [1, 1, 1, 1], [0, 1, 1, 1]], [c, PART.leaf, 0, 0], c > 0.84 ? lin([0xb0473c, 0xc9a24a, 0xc7bfd0][Math.floor(a * 3)]!) : lin(0x4c5f34));
          }
        }
      }
      // A string course over the ground floor, or none.
      if (u.wall.band > 0 && r(20) < 0.6) boss(m, f, 0, f.W, u.ground + u.wall.band - 0.008, u.ground + u.wall.band + 0.012, 0, 0.012, [u.seed, PART.stone, 0, 0], lin(0xb4aa96));
      // Its rainwater goods: a gutter that has dropped at one end, and a downpipe that finds its own way down.
      if (u.roof.axis === "z" && u.roof.kind !== "parapet") {
        const oy = u.roof.kind === "mansard" ? -u.roof.over * 1.2 : u.roof.kind === "hipped" ? (-u.roof.rise * u.roof.over * 2) / (u.x1 - u.x0) : (-u.roof.over * u.roof.rise) / ((u.x1 - u.x0) / 2);
        const y = u.eaves + oy - 0.022;
        const drop = 0.018 * r(21 + k);
        const g = (uu: number): number => y - drop * (r(23) < 0.5 ? uu / f.W : 1 - uu / f.W);
        const d = u.roof.over + 0.008;
        const iron = lin(r(24) < 0.6 ? 0x3a3f3d : 0x6a6458);
        const segs = 3;
        for (let q = 0; q < segs; q++) tube(m, [on(f, (f.W * q) / segs, g((f.W * q) / segs), d), on(f, (f.W * (q + 1)) / segs, g((f.W * (q + 1)) / segs), d)], 0.0135, iron, u.seed);
        // Down the wall in the widest clear strip nearest one end; where a window is in the way it steps aside.
        const cut = [...holes].sort((a, b) => a.u0 - b.u0);
        let best = 0.03;
        const free = (x: number): boolean => cut.every((h) => x < h.u0 - 0.03 || x > h.u1 + 0.03);
        for (let q = 0; q < 24; q++) {
          const x = r(25) < 0.5 ? 0.03 + (q * f.W) / 26 : f.W - 0.03 - (q * f.W) / 26;
          if (free(x)) {
            best = x;
            break;
          }
        }
        const jog = !u.lane && r(26) < 0.45 && free(best + 0.09) && best + 0.12 < f.W ? 0.09 : 0;
        const mid = mix(u.ground + 0.6, u.eaves - 0.35, r(27));
        const low = u.annex && k === (u.annex.side > 0 ? 0 : 1) ? u.annex.eaves + 0.3 : u.ground;
        const out = isLane ? 0.012 : 0.016;
        const line: V[] = [on(f, best, g(best), d), on(f, best, u.eaves + oy - 0.09, out)];
        if (jog > 0 && mid > low + 0.1) line.push(on(f, best, mid, out), on(f, best + jog, mid - 0.07, out), on(f, best + jog, low, out));
        else line.push(on(f, best, low, out));
        if (!isLane || !lane!.pipes.length) tube(m, line, 0.0105, iron, u.seed);
        else tube(m, [...line.slice(0, 2), on(f, best, low, out)], 0.0105, iron, u.seed);
      }
    }
  }
  roofOf(o, u, box, u.eaves, null);
  const cx = (u.x0 + u.x1) / 2;
  // A light high in an open gable.
  if (u.detail > 0 && (u.roof.kind === "gable" || u.roof.kind === "street gable" || u.roof.kind === "half-hip" || u.roof.kind === "mansard")) {
    for (const s of [-1, 1]) {
      const k = u.roof.axis === "z" ? (s > 0 ? 2 : 3) : s > 0 ? 0 : 1;
      if (u.roof.axis === "z" && u.next[s > 0 ? 1 : 0] !== null) continue;
      const f = faceOf(...box, k);
      const w = mix(0.05, 0.075, r(30 + s));
      const h = mix(0.09, 0.19, r(33 + s));
      if (u.roof.rise < h + 0.2 || r(36 + s) < 0.15) continue;
      const mid = f.W / 2 + (u.roof.axis === "z" ? u.roof.off * (f.W / 2) * (s > 0 ? 1 : -1) : 0);
      const y = u.eaves + u.roof.rise * 0.16;
      fillHole(o, u, f, { u0: mid - w, u1: mid + w, y0: y, y1: y + h, arch: 0, deep: 0, fill: r(40 + s) < 0.7 ? WINDOWS.indexOf("casement") : PANE.attic }, 0.003, lin(0xa89e8a));
    }
  }
  for (const s of u.stacks) stackOf(o, u, s);
  for (let k = 0; k < u.dormers; k++) {
    const L = u.z1 - u.z0;
    const q = u.z0 + (L * (k + 0.5)) / u.dormers + (r(50 + k) - 0.5) * 0.08;
    if (q - u.z0 < 0.16 || u.z1 - q < 0.16) continue;
    // Not where a stack stands.
    if (u.stacks.some((s) => Math.abs(s.z - q) < 0.24)) continue;
    for (const s of r(60) < 0.5 ? [1, -1] : [r(61) < 0.5 ? 1 : -1]) dormer(o, u, s, q, r(62) < 0.35);
  }
  // Rooflights let into the slates, off the ruler.
  if (near && u.roof.kind === "gable" && u.roof.axis === "z" && u.dormers === 0 && r(70) < 0.4) {
    const s = r(71) < 0.5 ? 1 : -1;
    const hp = (u.x1 - u.x0) / 2 - s * (u.roof.off * (u.x1 - u.x0)) / 2;
    const zc = mix(u.z0 + 0.2, u.z1 - 0.2, r(72));
    const at = (k: number, dz: number): V => [cx + (u.roof.off * (u.x1 - u.x0)) / 2 + s * hp * (1 - k), u.eaves + u.roof.rise * k + 0.012, zc + dz];
    const q = wind([at(0.42, -0.06), at(0.42, 0.06), at(0.62, 0.06), at(0.62, -0.06)]);
    const n = unit(cross(sub(q[1]!, q[0]!), sub(q[2]!, q[0]!)));
    o.pane.poly(q, n, [[0, 0, 0.12, 0.16], [1, 0, 0.12, 0.16], [1, 1, 0.12, 0.16], [0, 1, 0.12, 0.16]], [r(73), PANE.attic, r(74), 0], LEAD, lin(0xffb870), [0, 0, 0, 0]);
  }
  if (u.annex) annex(o, u);
  if (near && !u.lane && r(80) < 0.12) ivy(o, u, faceOf(...box, r(81) < 0.5 ? 0 : 1), u.eaves, 900);
  if (near && !u.lane && u.next[0] === null && r(82) < 0.2) ivy(o, u, faceOf(...box, 3), u.eaves, 800);
  if (near && !u.lane && u.next[1] === null && r(83) < 0.3) ivy(o, u, faceOf(...box, 2), u.eaves, 900);
}

/** The lower part built on to a house's side: its own walls and a roof that leans on the house. */
function annex(o: Out, u: Unit): void {
  const a = u.annex!;
  const s = a.side;
  const r = (q: number): number => pick(u.i * 8 + u.k, 260 + q);
  const z0 = u.z0 + (u.next[0] === null ? 0.05 * r(1) : 0) + (r(2) < 0.4 ? (u.z1 - u.z0) * 0.3 : 0);
  const z1 = u.z1 - 0.03 * r(3);
  const [x0, x1] = s > 0 ? [u.x1, u.x1 + a.w] : [u.x0 - a.w, u.x0];
  const kind = r(4) < 0.5 ? u.wall.kind : r(5) < 0.5 ? ("brick" as const) : ("render" as const);
  const w: Unit = { ...u, x0, x1, z0, z1, eaves: a.eaves, floors: Math.max(1, Math.round((a.eaves - u.ground) / u.storey)), k: u.k + 4, seed: r(6), wall: { kind, color: kind === u.wall.kind ? u.wall.color : lin(choose(kind === "brick" ? BRICK : LIME, r(7))), band: 0, bandColor: [1, 1, 1] }, win: { ...u.win, w: u.win.w * 0.85, h: u.win.h * 0.72, shutters: null, arch: 0, surround: 0, cols: Math.max(1, u.win.cols - 1) }, annex: null };
  const rise = 0.26;
  const out = s > 0 ? 0 : 1;
  for (const k of [out, 2, 3]) {
    const f = faceOf(x0, x1, z0, z1, k);
    const holes = openings(w, f, k, w.ground - 0.05, w.eaves, null, k !== out);
    if (u.detail === 0) wallFace(o, w, f, u.ground - 1.05, w.eaves, [], 0);
    else wallFace(o, w, f, u.ground - 1.05, w.eaves, holes, 0);
    if (k !== out) {
      // The wedge under the leaning roof.
      const hi = (k === 2) === s > 0 ? 0 : f.W;
      const pts: V[] = hi === 0 ? [on(f, 0, w.eaves), on(f, f.W, w.eaves), on(f, 0, w.eaves + rise)] : [on(f, 0, w.eaves), on(f, f.W, w.eaves), on(f, f.W, w.eaves + rise)];
      o.fabric.poly(pts, f.n, pts.map((p, i) => [i === 1 ? f.W : i === 0 ? 0 : hi, p[1] - w.ground, f.W, 9]), [w.seed, PART.wall, WALLS.indexOf(kind) + 16, 0], w.wall.color);
    }
  }
  const e = 0.045;
  const [lo, hi] = s > 0 ? [x1 + e, x0] : [x0 - e, x1];
  const oy = (-e * rise) / a.w;
  const pts: V[] = [[lo, w.eaves + oy + 0.01, z0 - 0.02], [lo, w.eaves + oy + 0.01, z1 + 0.02], [hi, w.eaves + rise + 0.01, z1 + 0.02], [hi, w.eaves + rise + 0.01, z0 - 0.02]];
  const col = a.cover === "lead" ? LEAD : lin(choose(a.cover === "slate" ? SLATES : PANS, r(8)));
  slope(o, w, wind(pts), a.cover, col, () => 0, 1, w.seed);
  const f = faceOf(x0, x1, z0, z1, out);
  boss(o.fabric, f, -0.02, f.W + 0.02, w.eaves + oy - 0.016, w.eaves + oy + 0.012, 0, e, [w.seed, PART.paint, 0, 0], lin(0x4a443c));
  // Lead dressed into the house's wall over it.
  const g = faceOf(u.x0, u.x1, z0, z1, out);
  boss(o.fabric, g, -0.02, f.W + 0.02, w.eaves + rise - 0.004, w.eaves + rise + 0.035, 0, 0.008, [w.seed, PART.lead, 0, 0], LEAD);
}

/** The old town's meshes by band, each surface its own geometry. `apart`: the houses drawn by themselves (the kit lane's). */
export type TownBand = { fabric: T.BufferGeometry; roof: T.BufferGeometry; pane: T.BufferGeometry };
export type TownGeometry = { bands: TownBand[]; apart: Map<number, TownBand>; landing: TownBand; ground: T.BufferGeometry; map: Uint8Array<ArrayBuffer>; tris: number };
const fresh = (): Out => ({ fabric: new Mesh(), roof: new Mesh(), pane: new Mesh() });

let kept: { key: readonly HouseAt[]; geo: TownGeometry } | null = null;
/** Builds the town, once for both of its hours: the night's and the dawn's towns are the same houses (their layouts are equal). */
export function buildTown(THREE: typeof T, houses: readonly HouseAt[], apart: readonly number[]): TownGeometry {
  const same = kept && kept.key.length === houses.length && kept.key.every((h, i) => h.top === houses[i]!.top && h.stand === houses[i]!.stand);
  if (same) return kept!.geo;
  const faces = laneFaces(THREE, houses);
  const bands = new Map<number, Out>();
  const alone = new Map<number, Out>();
  for (const h of houses) {
    if (!h.stand || !h.units) continue;
    const key = Math.floor(h.row / 3) * 3 + (h.col < 3 ? 0 : h.col < 7 ? 1 : 2);
    const own = apart.includes(h.i);
    const o = own ? fresh() : (bands.get(key) ?? fresh());
    if (own) alone.set(h.i, o);
    else bands.set(key, o);
    const lane = faces.find((f) => f.i === h.i) ?? null;
    for (const u of h.units) house(o, u, lane);
  }
  // The outskirts, the great buildings and the trees by side and depth, so a part out of the picture is not drawn.
  const part = (x: number, z: number): Out => {
    const key = 100 + (x < -7 ? 0 : x > 7 ? 1 : 2) * 10 + Math.floor(-z / 18);
    const o = bands.get(key) ?? fresh();
    bands.set(key, o);
    return o;
  };
  const plan = townPlan();
  for (const u of outskirts()) house(part(u.x0, u.z0), u, null);
  for (const l of plan.landmarks) landmarks(part(l.x, l.z), l);
  for (const t of plan.trees) treeAt(part(t.x, t.z).fabric, t);
  const land = fresh();
  landing(land);
  const done = (o: Out): TownBand => ({ fabric: o.fabric.geometry(THREE), roof: o.roof.geometry(THREE), pane: o.pane.geometry(THREE) });
  const all = [...bands.values(), ...alone.values(), land];
  const geo: TownGeometry = {
    bands: [...bands.values()].map(done),
    apart: new Map([...alone].map(([i, o]) => [i, done(o)])),
    landing: done(land),
    ground: hillMesh(THREE),
    map: groundMap(townFeet(houses)),
    tris: all.reduce((a, o) => a + (o.fabric.idx.length + o.roof.idx.length + o.pane.idx.length) / 3, 0),
  };
  kept = { key: houses.map((h) => ({ ...h })), geo };
  return geo;
}

/** The climbing ground: a sheet over the flat one wherever the hill stands over it. */
function hillMesh(THREE: typeof T): T.BufferGeometry {
  const pos: number[] = [];
  const idx: number[] = [];
  const [nx, nz] = [180, 260];
  for (let j = 0; j <= nz; j++)
    for (let i = 0; i <= nx; i++) {
      const x = -45 + i / 2;
      const z = 10 - j / 2;
      pos.push(x, STREET_LEVEL - 0.08 - 0.06 + hillAt(x, z), z);
    }
  const w = nx + 1;
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const [a, b, c, d] = [j * w + i, j * w + i + 1, (j + 1) * w + i + 1, (j + 1) * w + i];
      if ([a, b, c, d].every((q) => hillAt(pos[q * 3]!, pos[q * 3 + 2]!) < 0.001)) continue;
      idx.push(a, b, c, a, c, d);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(new Array((pos.length / 3) * 2).fill(0), 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// ---- the landing house ----

/** A slate's gauge (the part you see) and width on the landing roof, units: about 0.16 by 0.2 m. */
export const SLATE = { gauge: 0.035, w: 0.042, thick: 0.0038 } as const;

/**
 * The landing house: its walls as every house's (its lane side with nothing proud of it, since the letter falls past), and a roof laid
 * slate by slate. Every slate's tail lies on the one below, so it lifts by its own thickness; each is a hair askew, some have slipped, lost a corner or
 * gone. Nothing stands over the old slates' top plane, which the letter lies on (LANDING.thick over the wall's line).
 */
function landing(o: Out): void {
  const u = landingUnit();
  for (let k = 0; k < 4; k++) {
    const f = faceOf(u.x0, u.x1, u.z0, u.z1, k);
    const holes = openings(u, f, k, u.ground, u.eaves, null, false).filter((h) => !(k === 1 && h.door));
    wallFace(o, u, f, u.ground - 0.16, u.eaves, holes, 0);
  }
  const { half, rise, depth, over, thick } = LANDING;
  const [ax, ay, az] = LANDING_AT;
  const m = o.fabric;
  const P = [u.seed, PART.wall, 2 + 16, 0];
  for (const s of [-1, 1]) {
    const z = az + (s * depth) / 2;
    const tri: V[] = s > 0 ? [[ax - half, ay, z], [ax + half, ay, z], [ax, ay + rise, z]] : [[ax + half, ay, z], [ax - half, ay, z], [ax, ay + rise, z]];
    m.poly(tri, [0, 0, s], tri.map((p) => [p[0] - u.x0, p[1] - u.ground, 2 * half, u.eaves - u.ground]), P, u.wall.color);
    const f = faceOf(u.x0, u.x1, u.z0, u.z1, s > 0 ? 2 : 3);
    for (const [c, y, w, h] of [[half - 0.86, 0.2, 0.115, 0.34], [half + 0.9, 0.2, 0.115, 0.34], [half + 0.04, 0.98, 0.065, 0.17]] as const)
      fillHole(o, u, f, { u0: c - w, u1: c + w, y0: ay + y, y1: ay + y + h, arch: 0, deep: 0, fill: w > 0.08 ? 1 : PANE.attic }, 0.003, lin(0xb6a688));
  }
  // It was a store: a loading door in each gable, tarred boards on strap hinges under a hoist's beam, and the ends of the tie rods.
  for (const k of [2, 3]) {
    const f = faceOf(u.x0, u.x1, u.z0, u.z1, k);
    const c = half + (k === 2 ? -0.06 : 0.1);
    const y = ay + 0.12;
    const tar = lin(0x3a3a34);
    const wood = [0.31, PART.paint, 0, 0];
    boss(m, f, c - 0.2, c + 0.2, y - 0.03, y, 0, 0.05, [0.6, PART.stone, 0, 0], lin(0x8f8672));
    boss(m, f, c - 0.2, c + 0.2, y + 0.5, y + 0.545, 0, 0.012, [0.7, PART.stone, 0, 0], lin(0xa0957e));
    for (let q = 0; q < 8; q++) boss(m, f, c - 0.158 + q * 0.0395, c - 0.121 + q * 0.0395, y, y + 0.5, 0, 0.008 + 0.002 * pick(q, 91, k), [pick(q, 92, k), PART.paint, 0, 0], tar.map((v) => v * mix(0.7, 1.35, pick(q, 93, k))) as unknown as C3);
    for (const h of [0.09, 0.4]) for (const s of [-1, 1]) boss(m, f, c + (s < 0 ? -0.158 : 0.02), c + (s < 0 ? -0.02 : 0.158), y + h, y + h + 0.014, 0.008, 0.014, [0.2, PART.iron, 0, 0], lin(0x2c2e2c));
    boss(m, f, c - 0.022, c + 0.022, y + 0.6, y + 0.655, -0.1, 0.27, wood, lin(0x55493a));
    tube(m, [on(f, c, y + 0.6, 0.23), on(f, c, y + 0.52, 0.23)], 0.006, lin(0x2c2e2c), 0.4);
    for (const s of [-1.6, 1.5]) {
      const q = on(f, half + s, ay + 0.03, 0.009);
      const ring = Array.from({ length: 10 }, (_, w) => add(add(q, f.t, Math.cos((w / 10) * 6.283) * 0.036), UP, Math.sin((w / 10) * 6.283) * 0.036));
      m.poly(ring, f.n, ring.map(() => [0, 0, 1, 1]), [0.8, PART.iron, 0, 0], lin(0x33302c));
    }
  }
  // Its chimney, in the old one's place and size, so the aerial and the cowl still stand on it.
  const { size, base } = LANDING_CHIMNEY;
  const st: UnitStack = { x: base[0], z: base[2], hx: size[0] / 2, hz: size[2] / 2, y0: base[1] - 0.4, y1: base[1] + size[1] - 0.045, lean: [0, 0], pots: [[-0.22 * size[2], size[1] * 0.25, size[0] * 0.17], [0.22 * size[2], size[1] * 0.25, size[0] * 0.16]], alongZ: true, wall: "brick", color: lin(0x8a5a48) };
  stackOf(o, u, st);
  // Lead dressed round its foot over the slates.
  for (const k of [0, 1, 2, 3]) {
    const f = faceOf(st.x - st.hx, st.x + st.hx, st.z - st.hz, st.z + st.hz, k);
    const top = (x: number): number => ay + rise * (1 - Math.abs(x - ax) / half) + thick * 1.2;
    const [p, q] = [on(f, 0, 0), on(f, f.W, 0)];
    const [yp, yq] = [top(p[0]), top(q[0])];
    m.poly([on(f, 0, yp - 0.03, 0.006), on(f, f.W, yq - 0.03, 0.006), on(f, f.W, yq + 0.07, 0.006), on(f, 0, yp + 0.07, 0.006)], f.n, [[0, 0, 1, 1], [1, 0, 1, 1], [1, 1, 1, 1], [0, 1, 1, 1]], [0.5, PART.lead, 0, 0], LEAD);
  }
  const a = Math.atan2(rise, half);
  const [ca, sa] = [Math.cos(a), Math.sin(a)];
  const len = (half + over) / ca;
  const Z = depth / 2 + over;
  for (const s of [-1, 1]) {
    // A place on the slope: d down it from the ridge, z along it, h over the old slates' underside (the wall's line).
    const at = (d: number, z: number, h: number): V => [ax + s * (d * ca + h * sa), ay + rise - d * sa + h * ca, az + z];
    const n: V = [s * sa, ca, 0];
    const top = thick;
    // The boards under them, dark, seen only where a slate has gone.
    const bed: V[] = wind([at(len - 0.01, -Z + 0.01, top - 0.016), at(len - 0.01, Z - 0.01, top - 0.016), at(0, Z - 0.01, top - 0.016), at(0, -Z + 0.01, top - 0.016)]);
    o.roof.poly(bed, n, [[0, 0, 0, 9], [1, 0, 0, 9], [1, 1, 0, 9], [0, 1, 0, 9]], [0.3, 5, 0, 2], lin(0x2c2620));
    const edge: V[] = [at(len, -Z, top - 0.05), at(len, Z, top - 0.05), at(len, Z, top - 0.004), at(len, -Z, top - 0.004)];
    const en: V = [s * ca, -sa, 0];
    m.poly(s < 0 ? edge : [...edge].reverse(), en, [[0, 0, 3, 0.05], [3, 0, 3, 0.05], [3, 0.05, 3, 0.05], [0, 0.05, 3, 0.05]], [0.4, PART.paint, 0, 0], lin(0x4a443c));
    const rows = Math.ceil(len / SLATE.gauge);
    for (let q = 0; q < rows; q++) {
      const tail = len - q * SLATE.gauge;
      const head = Math.max(tail - SLATE.gauge * 1.7, 0.0);
      let z = -Z - SLATE.w * pick(q, 60 + s);
      for (let c = 0; z < Z; c++) {
        const id = q * 256 + c;
        const r = (k: number): number => pick(id, 40 + k, s + 1);
        const w = SLATE.w * mix(0.72, 1.3, r(1));
        const z0 = Math.max(z + 0.0012, -Z);
        const z1 = Math.min(z + w - 0.0012, Z);
        z += w;
        if (z1 - z0 < 0.008) continue;
        if (r(2) < 0.004) continue;
        const slip = r(3) < 0.02 ? 0.02 * r(4) : 0.0035 * (r(4) - 0.5);
        const skew = (r(5) - 0.5) * (r(6) < 0.07 ? 0.012 : 0.003);
        // Lift: the tail stands on the slate below; a few are bowed up by a nail or a wad of moss.
        const lift = top - 0.0035 - 0.0025 * r(7) + (r(8) < 0.05 ? 0.0025 : 0);
        const T0 = Math.min(tail + slip, len + 0.006);
        const hd = lift - SLATE.thick * 1.7;
        const th = SLATE.thick * mix(0.7, 1.15, r(9));
        // A lost corner: the tail's outline has a cut.
        const cut = r(10) < 0.1 ? mix(0.005, 0.013, r(11)) : 0;
        const cutS = r(12) < 0.5;
        const tailLine: [number, number][] = [[z0, T0 + skew]];
        if (cut && cutS) tailLine.splice(0, 1, [z0, T0 + skew - cut], [z0 + cut * 1.2, T0 + skew]);
        // A nibbled edge: one more point along it, a hair short.
        tailLine.push([mix(z0, z1, 0.35 + 0.3 * r(13)), T0 - 0.003 * r(14)]);
        if (cut && !cutS) tailLine.push([z1 - cut * 1.2, T0 - skew], [z1, T0 - skew - cut]);
        else tailLine.push([z1, T0 - skew]);
        const topPts: V[] = [...tailLine.map(([zz, d]) => at(d, zz, lift)), at(head, z1, hd), at(head, z0, hd)];
        const tilt = unit([n[0] + s * ca * -0.03 + (r(15) - 0.5) * 0.02, n[1], (r(16) - 0.5) * 0.045]);
        const F = [...tailLine.map(([zz, d]) => [zz - z0, T0 - d, z1 - z0, tail / len]), [z1 - z0, T0 - head, z1 - z0, tail / len], [0, T0 - head, z1 - z0, tail / len]];
        const tone = mix(0.82, 1.16, r(17)) * (r(18) < 0.03 ? 1.3 : 1);
        const hue = r(19);
        const c0 = lin(hue < 0.7 ? 0x333f50 : hue < 0.9 ? 0x3a4855 : 0x3f4050);
        const col: C3 = [c0[0] * tone, c0[1] * tone, c0[2] * tone];
        const PP = [r(20), 5, 0, 0];
        const good = s < 0;
        o.roof.poly(good ? [...topPts].reverse() : topPts, tilt, good ? [...F].reverse() : F, PP, col);
        // The tail's edge, a broken face the light catches or leaves dark.
        for (let k = 0; k + 1 < tailLine.length; k++) {
          const [p, g] = [tailLine[k]!, tailLine[k + 1]!];
          const e: V[] = [at(p[1], p[0], lift), at(g[1], g[0], lift), at(g[1], g[0], lift - th), at(p[1], p[0], lift - th)];
          o.roof.poly(good ? e : [...e].reverse(), en, [[0, 0, 1, 0], [1, 0, 1, 0], [1, 0, 1, 0], [0, 0, 1, 0]], [r(20), 5, 0, 1], col);
        }
      }
    }
    // Moss: cushions in the joints, thick toward the eave and in the shelter of the ridge, clear of the letter's way (z within 0.75 of
    // where it lies and slides, down the lane side).
    for (let q = 0; q < 1500; q++) {
      const r = (k: number): number => pick(q, 900 + k, s + 1);
      const d = len * (r(1) < 0.6 ? 1 - 0.55 * r(2) ** 2 : 0.04 + 0.9 * r(2));
      const z = (r(3) - 0.5) * 2 * (Z - 0.05);
      const patch = 0.5 + 0.5 * Math.sin(z * 4.1 + Math.floor(d * 5) + s) * Math.sin(d * 5.3 + 1.7 * z);
      if (r(4) > patch * patch * 0.8 + 0.05) continue;
      if (s < 0 && Math.abs(z - (LANDING_WAY - az)) < 0.75) continue;
      const row = Math.round((len - d) / SLATE.gauge);
      const dd = len - row * SLATE.gauge + 0.004;
      const g = mix(0.006, 0.017, r(5) ** 2);
      const c = lin([0x4d5a2c, 0x5f6a34, 0x3c4826, 0x77774a][Math.floor(r(6) * 4)]!);
      const y = top - 0.007;
      const cap: V = at(dd, z, y + g * 0.65);
      const ring = Array.from({ length: 6 }, (_, k) => {
        const w = (k / 6) * 6.283;
        const e = g * mix(0.8, 1.3, pick(q * 8 + k, 77));
        return { p: at(dd + Math.sin(w) * e * 0.8, z + Math.cos(w) * e * 1.4, y), w };
      });
      for (let k = 0; k < 6; k++) {
        const [p, h] = [ring[k]!, ring[(k + 1) % 6]!];
        const e: V[] = [p.p, h.p, cap];
        const cr = cross(sub(e[1]!, e[0]!), sub(e[2]!, e[0]!));
        m.poly(cr[1] > 0 ? e : [...e].reverse(), unit(cr[1] > 0 ? cr : [-cr[0], -cr[1], -cr[2]]), [[0, 0, 1, 1], [1, 0, 1, 1], [1, 1, 1, 1]], [r(7), PART.leaf, 1, 0], c);
      }
    }
  }
  // Its verges: a run of lead dressed over the slates' ends and down the gable, in lengths, each lapped on the next. They show where the
  // slope stops. And the lane side's gutter, hung under the slates' tails, below the way the letter goes.
  for (const s of [-1, 1])
    for (const e of [-1, 1]) {
      const at = (d: number, w: number, h: number): V => [ax + s * (d * ca + h * sa), ay + rise - d * sa + h * ca, az + e * w];
      const N = 6;
      for (let k = 0; k < N; k++) {
        const [d0, d1] = [(len * k) / N, (len * (k + 1)) / N + 0.012];
        const [h0, h1] = [thick + 0.002, thick + 0.0055];
        const ring: [number, number][] = [[Z - 0.085, 0], [Z - 0.03, 0.002], [Z - 0.012, 0.017], [Z + 0.008, 0.012], [Z + 0.012, -0.07]];
        for (let q = 0; q + 1 < ring.length; q++) {
          const [g, h] = [ring[q]!, ring[q + 1]!];
          const p = [at(d0, g[0], h0 + g[1]), at(d1, g[0], h1 + g[1]), at(d1, h[0], h1 + h[1]), at(d0, h[0], h0 + h[1])];
          const nn = unit(cross(sub(p[1]!, p[0]!), sub(p[3]!, p[0]!)));
          const out = nn[1] + e * nn[2] > 0 ? nn : ([-nn[0], -nn[1], -nn[2]] as V);
          m.poly(p, out, [[d0, 0, 1, 1], [d1, 0, 1, 1], [d1, 0.05, 1, 1], [d0, 0.05, 1, 1]], [pick(k, 86, s * 2 + e), PART.lead, 0, 0], LEAD.map((v) => v * 0.62) as unknown as C3);
        }
      }
    }
  {
    const x = ax - half - over - 0.022;
    const y = ay - (over * rise) / half - 0.03;
    tube(m, [[x, y, az - Z], [x, y - 0.008, az], [x, y - 0.016, az + Z]], 0.024, lin(0x33393a), 0.3);
  }
  // The ridge: clay tiles bedded in lime, each a hair off the next, a few newer.
  const N = 40;
  for (let k = 0; k < N; k++) {
    const [z0, z1] = [az - Z + 0.02 + ((2 * Z - 0.04) * k) / N, az - Z + 0.02 + ((2 * Z - 0.04) * (k + 1)) / N - 0.003];
    const j = (pick(k, 81) - 0.5) * 0.008;
    const g = 0.055;
    const y = ay + rise + thick / ca - 0.02 + j;
    const c = lin(pick(k, 82) < 0.12 ? 0xa8603e : pick(k, 83) < 0.5 ? 0x7d4a38 : 0x6b4438);
    const ring: [number, number][] = [[-g, -0.026], [-g * 0.72, 0.012], [-g * 0.3, 0.034], [g * 0.3, 0.034], [g * 0.72, 0.012], [g, -0.026]];
    for (let q = 0; q + 1 < ring.length; q++) {
      const [e, h] = [ring[q]!, ring[q + 1]!];
      const n = unit([-(h[1] - e[1]), h[0] - e[0], 0]);
      m.poly([[ax + e[0], y + e[1], z1], [ax + h[0], y + h[1], z1], [ax + h[0], y + h[1], z0], [ax + e[0], y + e[1], z0]], n, [[0, 0, 1, 1], [1, 0, 1, 1], [1, 1, 1, 1], [0, 1, 1, 1]], [pick(k, 84), PART.clay, 0, 0], c);
    }
    m.poly(ring.map(([x, h]) => [ax + x, y + h, z1] as V).reverse(), [0, 0, 1], ring.map(() => [0, 0, 1, 1]), [0.5, PART.stone, 0, 0], lin(0x8d8574));
  }
  // Its gutter and pipe on the side away from the lane, as before.
  const gx = ax + half + over - 0.03;
  const gy = ay - (over * rise) / half - 0.03;
  tube(m, [[gx, gy, az - Z], [gx, gy - 0.02, az], [gx, gy - 0.012, az + Z]], 0.026, lin(0x3a3f3d), 0.3);
  tube(m, [[gx, gy - 0.02, az + 1.3], [ax + half + 0.03, gy - 0.18, az + 1.3], [ax + half + 0.03, u.ground, az + 1.3]], 0.019, lin(0x3a3f3d), 0.3);
}
/** Where the letter lies on the landing roof and slides off it (route.ts LETTER), z. */
export const LANDING_WAY = -27.45;
