// The lane's props: what makes it a lived-in lane at 16 to 22 s, seen as the camera drops from the roof and as it runs low
// down the gutter. Each piece is a per-piece call (notes.md, 'Props'): the bins, the recycling boxes, the wall lanterns, the downpipe
// shoes, a boot scraper, the name plate and the house numbers are hand-built here; the bin bags are Poly Haven's trashbag (CC0), decimated;
// the weeds, the fallen leaves and the litter are cards from one atlas cut from CC0 plant maps (and litter drawn for it); the manhole, the
// gully grate and the utility covers are painted in the lane floor's shader (coded.ts PROP_FLOOR), so they have no geometry to z-fight.
// Every piece is placed from the town's layout (houses.ts laneFaces: each lane house's face, doors and downpipes) and a hash of the house
// index, never a random draw; each rests on the street or a wall, and stays out of the gutter's water and off the letter's way.
// Units are the town's (1 unit about 5 m). Every number is by eye.
import { placeOf } from "./oldtown.js";
import type * as T from "three";
import { LANDING_CHIMNEY, POT, STACKS, STACK_CAP, TOWN_GRID, houseMatrix, laneFaces, potOffsets, type HouseAt, type LaneFace } from "./houses.js";
import { COPE_Y, END_Z, LANE_PLAN, MOUTH, STREET_Y } from "./route.js";
import type { Pictures } from "./surfaces.js";

type V = [number, number, number];
/** A hash of a house index and a salt, 0 to 1 (integer arithmetic, the same on every machine). */
export function propHash(i: number, salt: number): number {
  let h = (Math.imul(i, 374761393) + Math.imul(salt, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** The ground's top under the closes (take.ts: the ground's boxes stand 0.1 tall at -9). */
export const YARD_Y = -8.95;
/** The gutter's water channel with its margin: nothing of a prop stands over it. */
export const GUTTER_KEEP = [LANE_PLAN.gutter[0] - 0.05, LANE_PLAN.gutter[1] + 0.05] as const;
/** A bin, local units: its width (across its front), its depth (front to back) and its height to the lid's top. */
export const BIN = { w: 0.116, d: 0.148, h: 0.21 } as const;
export const BOX = { w: 0.12, d: 0.08, h: 0.07 } as const;
/** The band round the gutter that weeds, leaves and litter keep out of: x, along the lane and at the end wall's foot. Inside it a card
 * on the setts or the pavement would come nearer the camera than the houses do at that moment (round1c/m6/tools/cardmargin.mjs): the
 * camera runs 0.25 over the water from 18 s and passes into the pipe at 22.3 s, when house 137's bounds, 0.888 away, are nearest. Along
 * the lane the band stops short of 125's wall foot: there 125's own bounds are already as near. */
export const CAM_KEEP = { lane: [-3.45, -2.0], head: [-3.58, -1.7] } as const;
/** The bag's scale (its model is in metres; the town's 1 unit is about 5 m). */
export const BAG_SCALE = 0.15;
/** The lanterns' scale on their drawn size: 1.2 makes the glass box 0.38 m tall and the bracket 0.6 m out from the wall. */
export const LAMP_SCALE = 1.2;

/** A footprint on the floor for its contact darkening (coded.ts PROP_FLOOR): middle x, z and half extents. */
export type PropFoot = [number, number, number, number];
/** What the lane's floor paints: a manhole [x, z, radius], a gully grate and two utility covers [x, z, half x, half z]. */
export type PropDecals = { manhole: V; gully: [number, number, number, number]; covers: [number, number, number, number][] };
export type BinAt = { k: string; at: V; turn: number; body: number; lid: number; num: number };
export type BoxAt = { k: string; at: V; turn: number; col: number };
export type LampAt = { k: string; at: V; out: number };
export type BagAt = { at: V; turn: number; tip: number; squash: number };
/** A weed tuft: its foot, its atlas cell, its height, its turn and its tint. */
export type TuftAt = { at: V; cell: string; h: number; turn: number; tint: V };
/** A card lying on the ground (a fallen leaf, a scrap of litter): its middle, its atlas cell, its size and its turn. */
export type ScatterAt = { at: V; cell: string; s: number; turn: number; tint: V };
export type PropPlan = {
  bins: BinAt[];
  boxes: BoxAt[];
  lamps: LampAt[];
  bags: BagAt[];
  shoes: { at: V; out: number }[];
  scraper: { at: V; out: number };
  /** The street's name plate; null where something else carries it (the kit proof's lane end, kitlane.ts). */
  plate: { at: V; out: number } | null;
  number: { at: V; out: number; num: number };
  tufts: TuftAt[];
  scatter: ScatterAt[];
  decals: PropDecals;
  feet: PropFoot[];
};

/** The atlas's cells (bars/02-letter/props/weeds_atlas.webp, its sidecar): u0, v0, du, dv. T: tall tufts, S: short ones, F: fallen
 * leaves, P: litter. Each tuft's foot is at its cell's bottom middle; the tufts' cells are cut to the plant (3 px over its top, 2 px each
 * side of its widest leaf, kept centred on the foot), so a tuft's height is the plant's. */
export const ATLAS: Record<string, readonly [number, number, number, number]> = {
  T0: [0.0078125, 0.5, 0.234375, 0.205078],
  T1: [0.25, 0.5, 0.25, 0.445312],
  T2: [0.5, 0.5, 0.25, 0.257812],
  T3: [0.753906, 0.5, 0.242188, 0.189453],
  S0: [0.0195312, 0.25, 0.210938, 0.0683594],
  S1: [0.320312, 0.25, 0.109375, 0.0507812],
  S2: [0.554688, 0.25, 0.140625, 0.117188],
  S3: [0.798828, 0.25, 0.152344, 0.121094],
  F0: [0, 0.125, 0.125, 0.125],
  F1: [0.125, 0.125, 0.125, 0.125],
  F2: [0.25, 0.125, 0.125, 0.125],
  F3: [0.375, 0.125, 0.125, 0.125],
  F4: [0.5, 0.125, 0.125, 0.125],
  F5: [0.625, 0.125, 0.125, 0.125],
  P0: [0, 0, 0.125, 0.125],
  P1: [0.125, 0, 0.125, 0.125],
  P2: [0.25, 0, 0.125, 0.125],
  P3: [0.375, 0, 0.125, 0.125],
  P4: [0.5, 0, 0.125, 0.125],
  P5: [0.625, 0, 0.125, 0.125],
};
/** The plate picture (bars/02-letter/props/plate.webp): the name plate, a white patch for plain pieces, and four painted numbers. */
export const PLATE_UV = {
  name: [0, 0.5, 1, 0.5],
  white: [0.0625, 0.25],
  nums: { 7: 0, 9: 1, 11: 2, 8: 3 } as Record<number, number>,
  num: (k: number): [number, number, number, number] => [(32 + 56 * k) / 256, 4 / 128, 56 / 256, 56 / 128],
} as const;

/** Council colours, sRGB, weathered: green, grey, blue and brown bodies; lids of their own colour or another. */
const BIN_COLS = { green: 0x2d4a33, grey: 0x55595b, blue: 0x2b4569, brown: 0x4d3a2a, black: 0x262729 } as const;

const face = (faces: LaneFace[], i: number): LaneFace => {
  const f = faces.find((x) => x.i === i);
  if (!f) throw new Error("bar 02: no lane face for house " + i);
  return f;
};
const door = (f: LaneFace): number => {
  const d = f.bays.find((b) => b.kind === 0);
  if (!d) throw new Error("bar 02: house " + f.i + " has no door");
  return d.z;
};

/** Where every prop stands: from the lane's faces (houses.ts laneFaces) and a hash of each house's index. */
export function propPlan(THREE: typeof T, houses: readonly HouseAt[]): PropPlan {
  const faces = laneFaces(THREE, houses);
  const [h111, h123, h125, h135, h99, h137] = [111, 123, 125, 135, 99, 137].map((i) => face(faces, i)) as [LaneFace, LaneFace, LaneFace, LaneFace, LaneFace, LaneFace];
  const jit = (i: number, salt: number, a: number): number => (propHash(i, salt) - 0.5) * 2 * a;
  // The bins: against a lane front beside its door, the handle to the wall; their turn a little off square, by the house.
  const binAgainst = (k: string, f: LaneFace, along: number, body: number, lid: number, num: number, gap = 0.012): BinAt => ({
    k,
    at: [f.x + f.out * (gap + BIN.d / 2), f.street, door(f) + along],
    turn: (f.out > 0 ? Math.PI / 2 : -Math.PI / 2) + jit(f.i, 1, 0.08),
    body,
    lid,
    num,
  });
  // The close between 99 and 111: its mouth's middle along z, a step back from the lane's setts.
  const closeZ = (h99.z1 + h111.z0) / 2;
  const bins: BinAt[] = [
    binAgainst("B1", h111, -0.27, BIN_COLS.green, BIN_COLS.green, 7),
    binAgainst("B2", h123, 0.28, BIN_COLS.grey, BIN_COLS.blue, 9),
    binAgainst("B3", h135, 0.27, BIN_COLS.green, BIN_COLS.green, 11),
    // B4 stands side on in the close's mouth, on the closes' ground; a garden-waste brown, no number (a shared one).
    { k: "B4", at: [h111.x - 0.215, YARD_Y, closeZ + 0.15], turn: Math.PI + jit(99, 2, 0.15), body: BIN_COLS.brown, lid: BIN_COLS.brown, num: 0 },
  ];
  const boxes: BoxAt[] = [
    { k: "R1", at: [h111.x + h111.out * (0.01 + BOX.d / 2), h111.street, door(h111) - 0.43], turn: Math.PI / 2 + jit(111, 3, 0.1), col: 0x24426e },
    { k: "R2", at: [h125.x + h125.out * (0.01 + BOX.d / 2), h125.street, door(h125) - 0.33], turn: Math.PI / 2 + jit(125, 3, 0.1), col: 0x284a78 },
  ];
  // Lanterns over the doors of 111, 125 and 135, their brackets on the string course.
  const lamp = (k: string, f: LaneFace): LampAt => ({ k, at: [f.x, f.course + 0.045, door(f)], out: f.out });
  const lamps = [lamp("L1", h125), lamp("L2", h111), lamp("L3", h135)];
  // The bags against 125, between its corner and its window (the survey's G1): one upright, one tipped against it.
  const gz = h125.z0 - 0.32;
  const bags: BagAt[] = [
    { at: [h125.x + h125.out * 0.05, h125.street, gz], turn: 0.6 + jit(125, 4, 0.3), tip: 0, squash: 0.9 },
    { at: [h125.x + h125.out * 0.055, h125.street, gz - 0.085], turn: 2.1 + jit(125, 5, 0.3), tip: 0.22, squash: 0.85 },
  ];
  const shoes = [h111, h123, h125, h137].flatMap((f) => f.pipes.map((z) => ({ at: [f.x, f.street, z] as V, out: f.out })));
  // The gully under 125's downpipe; a manhole in the setts; a utility cover on the pavement past the landing house and a stopcock's in the setts.
  const pz = h125.pipes[0]!;
  const decals: PropDecals = {
    manhole: [-3.7, -30.0, 0.065],
    gully: [h125.x + h125.out * 0.05, pz, 0.028, 0.04],
    covers: [
      [-2.06, -28.3, 0.03, 0.045],
      [-3.32, -32.55, 0.016, 0.016],
    ],
  };
  // Weeds: crossed cards in strips at the wall feet and the end wall's foot and coping, and in the setts' edge over the gutter.
  const tufts: TuftAt[] = [];
  let n = 0;
  const strip = (x0: number, x1: number, z0: number, z1: number, y: number, count: number, cells: string[], h0: number, h1: number, keep?: (z: number) => boolean): void => {
    for (let k = 0; k < count; k++) {
      const s = n++;
      const u = (k + 0.2 + 0.6 * propHash(s, 11)) / count;
      const x = x0 + (x1 - x0) * u;
      const z = z0 + (z1 - z0) * u;
      if (keep && !keep(z)) continue;
      const g = propHash(s, 13);
      tufts.push({ at: [x, y, z], cell: cells[Math.floor(propHash(s, 12) * cells.length)]!, h: h0 + (h1 - h0) * propHash(s, 14), turn: propHash(s, 15) * Math.PI, tint: [0.62 + 0.2 * g, 0.66 + 0.12 * g, 0.5 + 0.1 * propHash(s, 16)] });
    }
  };
  const SETT_Y = STREET_Y + 0.09;
  const PAVE_Y = STREET_Y + 0.13;
  // The end wall's foot, both sides of the gutter, and its coping's top.
  // (135 and 137 stand across the end wall's line, so each strip stops short of their faces.)
  // Nothing stands or lies in CAM_KEEP, the band round the gutter where a card would come nearer the camera than the houses do.
  strip(h135.x + h135.out * 0.03, CAM_KEEP.head[0], END_Z + 0.012, END_Z + 0.012, SETT_Y, 9, ["T0", "T2", "T3", "S2", "S3", "T0", "T1"], 0.04, 0.085);
  strip(CAM_KEEP.head[1], h137.x + h137.out * 0.03, END_Z + 0.012, END_Z + 0.012, PAVE_Y, 3, ["S2", "S3", "S0"], 0.025, 0.05);
  strip(LANE_PLAN.road - 0.3, LANE_PLAN.kerb + 0.6, END_Z - 0.3, END_Z - 0.3, MOUTH[1] + 1.09, 8, ["T0", "T3", "T1", "S3", "T2"], 0.035, 0.065);
  // Two bigger clumps where the end wall meets the houses' corners: a dock on the setts' side, a dandelion on the pavement's.
  tufts.push({ at: [h135.x + h135.out * 0.05, SETT_Y, END_Z + 0.02], cell: "T2", h: 0.1, turn: 0.4 + jit(135, 6, 0.2), tint: [0.72, 0.74, 0.55] });
  tufts.push({ at: [h137.x + h137.out * 0.05, PAVE_Y, END_Z + 0.02], cell: "T0", h: 0.075, turn: 1.1 + jit(137, 6, 0.2), tint: [0.75, 0.75, 0.56] });
  // In the setts' joints, just outside the camera's band.
  strip(CAM_KEEP.lane[0] - 0.01, CAM_KEEP.lane[0] - 0.04, -29.0, -33.2, SETT_Y, 5, ["S1", "S2", "S3", "S0"], 0.012, 0.022);
  // The feet of 123 and 125 (clear of their doors, bins, gully and bags), and of 99 and 111 by the bins seen at 16.5 to 17.5 s.
  const clear = (zs: [number, number][]) => (z: number) => zs.every(([a, b]) => z < Math.min(a, b) || z > Math.max(a, b));
  const d123 = door(h123);
  const d125 = door(h125);
  const d111 = door(h111);
  strip(h123.x + h123.out * 0.012, h123.x + h123.out * 0.012, h123.z0 - 0.05, h123.z1 + 0.05, h123.street, 5, ["S0", "S2", "T3", "S3"], 0.018, 0.035, clear([[d123 - 0.2, d123 + 0.2], [d123 + 0.18, d123 + 0.38]]));
  strip(h125.x + h125.out * 0.012, h125.x + h125.out * 0.012, h125.z0 - 0.05, h125.z1 + 0.05, h125.street, 6, ["S0", "S1", "S3", "S2"], 0.016, 0.03, clear([[d125 - 0.2, d125 + 0.2], [pz - 0.06, pz + 0.06], [gz - 0.17, gz + 0.08], [d125 - 0.42, d125 - 0.24]]));
  const d99 = door(h99);
  strip(h99.x + h99.out * 0.012, h99.x + h99.out * 0.012, h99.z0 - 0.05, h99.z1 + 0.05, h99.street, 5, ["S0", "S2", "S3", "T3"], 0.018, 0.035, clear([[d99 - 0.2, d99 + 0.2]]));
  strip(h111.x + h111.out * 0.012, h111.x + h111.out * 0.012, h111.z0 - 0.05, h111.z1 + 0.05, h111.street, 4, ["S0", "S2", "S3"], 0.016, 0.03, clear([[d111 - 0.2, d111 + 0.2], [d111 - 0.52, d111 - 0.2]]));
  // Fallen leaves and litter: along the setts' edge over the gutter, the end wall's foot, the wall feet, the close's mouth. None in the water.
  const scatter: ScatterAt[] = [];
  let m = 0;
  const lay = (x: number, y: number, z: number, cells: string[], s: number): void => {
    const q = m++;
    const g = propHash(q, 21);
    scatter.push({ at: [x, y + 0.0008, z], cell: cells[Math.floor(propHash(q, 22) * cells.length)]!, s: s * (0.8 + 0.4 * propHash(q, 23)), turn: propHash(q, 24) * Math.PI * 2, tint: [0.75 + 0.2 * g, 0.75 + 0.2 * g, 0.75 + 0.2 * g] });
  };
  const LEAVES = ["F0", "F1", "F2", "F3", "F4", "F5"];
  for (let k = 0; k < 9; k++) lay(CAM_KEEP.lane[0] - 0.03 - 0.12 * propHash(k, 31), SETT_Y, -28.6 - k * 0.55 - 0.3 * propHash(k, 32), LEAVES, 0.03);
  for (let k = 0; k < 5; k++) lay(LANE_PLAN.road + 0.12 + (CAM_KEEP.head[0] - 0.05 - LANE_PLAN.road - 0.12) * propHash(k, 33), SETT_Y, END_Z + 0.03 + 0.05 * propHash(k, 34), LEAVES, 0.032);
  [h125.z0 - 0.55, h125.z0 - 0.72, d125 + 0.25, h125.z1 + 0.07].forEach((z, k) => lay(h125.x + h125.out * (0.03 + 0.05 * propHash(k, 35)), h125.street, z, LEAVES, 0.028));
  for (let k = 0; k < 3; k++) lay(h111.x - 0.3 - 0.15 * propHash(k, 36), YARD_Y, closeZ - 0.15 + 0.12 * k, LEAVES, 0.035);
  lay(h125.x + h125.out * 0.035, h125.street, h125.z0 - 0.04, ["P0"], 0.03);
  lay(h111.x + h111.out * 0.06, h111.street, d111 + 0.3, ["P2"], 0.022);
  lay(h123.x + h123.out * 0.06, h123.street, d123 - 0.35, ["P4"], 0.03);
  lay(CAM_KEEP.head[0] - 0.15, SETT_Y, END_Z + 0.09, ["P1"], 0.03);
  lay(h123.x + h123.out * 0.05, h123.street, h123.z1 + 0.25, ["P3"], 0.022);
  lay(h111.x - 0.25, YARD_Y, closeZ - 0.05, ["P5"], 0.035);
  const feet: PropFoot[] = [
    ...bins.map((b): PropFoot => [b.at[0], b.at[2], (Math.abs(Math.cos(b.turn)) * BIN.w + Math.abs(Math.sin(b.turn)) * BIN.d) / 2, (Math.abs(Math.sin(b.turn)) * BIN.w + Math.abs(Math.cos(b.turn)) * BIN.d) / 2]),
    ...boxes.map((b): PropFoot => [b.at[0], b.at[2], BOX.d / 2 + 0.004, BOX.w / 2 + 0.004]),
    [bags[0]!.at[0], (bags[0]!.at[2] + bags[1]!.at[2]) / 2, 0.045, 0.09],
  ];
  return {
    bins,
    boxes,
    lamps,
    bags,
    shoes,
    scraper: { at: [h125.x, h125.street, d125 - h125.step - 0.03], out: h125.out },
    plate: { at: [h125.x, h125.datum + 0.47, h125.z0 - 0.12], out: h125.out },
    number: { at: [h125.x, h125.datum + 0.3, d125 + 0.19], out: h125.out, num: 8 },
    tufts,
    scatter,
    decals,
    feet,
  };
}

// ---- building: one merged geometry per surface ----

/** Collects pieces into one non-indexed geometry: position, normal, uv, colour (linear) and rm (roughness, metalness). */
class Merge {
  pos: number[] = [];
  nrm: number[] = [];
  uv: number[] = [];
  col: number[] = [];
  rm: number[] = [];
  private THREE: typeof T;
  constructor(THREE: typeof T) {
    this.THREE = THREE;
  }
  /** A three.js geometry (indexed or not), placed by m, one colour (or a colour per vertex from `shade`, given its local point). */
  put(g: T.BufferGeometry, m: T.Matrix4, col: T.Color, rm: [number, number], opts: { uv?: [number, number]; flat?: boolean; shade?: (p: T.Vector3) => number } = {}): void {
    const THREE = this.THREE;
    let q = g.index ? g.toNonIndexed() : g;
    if (opts.flat) {
      q.deleteAttribute("normal");
      q.computeVertexNormals();
    }
    const p = q.getAttribute("position");
    const nn = q.getAttribute("normal");
    const uv = q.getAttribute("uv");
    const nm = new THREE.Matrix3().getNormalMatrix(m);
    const v = new THREE.Vector3();
    const w = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const k = opts.shade ? opts.shade(v) : 1;
      w.copy(v).applyMatrix4(m);
      this.pos.push(w.x, w.y, w.z);
      w.fromBufferAttribute(nn, i).applyMatrix3(nm).normalize();
      this.nrm.push(w.x, w.y, w.z);
      if (opts.uv) this.uv.push(opts.uv[0], opts.uv[1]);
      else if (uv) this.uv.push(uv.getX(i), uv.getY(i));
      else this.uv.push(0, 0);
      this.col.push(col.r * k, col.g * k, col.b * k);
      this.rm.push(rm[0], rm[1]);
    }
    if (q !== g) q.dispose();
  }
  geometry(): T.BufferGeometry {
    const THREE = this.THREE;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.nrm, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute("rm", new THREE.Float32BufferAttribute(this.rm, 2));
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  }
}

/** A matrix from a place, a turn about y and optionally a further local transform. */
function place(THREE: typeof T, at: V, turn: number, local?: T.Matrix4): T.Matrix4 {
  const m = new THREE.Matrix4().makeRotationY(turn).setPosition(...at);
  return local ? m.multiply(local) : m;
}
/** A box from its middle and size (local). */
const boxAt = (THREE: typeof T, size: V, mid: V): [T.BufferGeometry, T.Matrix4] => [new THREE.BoxGeometry(...size), new THREE.Matrix4().makeTranslation(...mid)];
/** A frustum box: a unit box whose half extents run from `bot` at y0 to `top` at y1 (x, z). */
function frustum(THREE: typeof T, bot: [number, number], top: [number, number], y0: number, y1: number): T.BufferGeometry {
  const g = new THREE.BoxGeometry(1, 1, 1).toNonIndexed();
  const p = g.getAttribute("position") as T.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const k = p.getY(i) + 0.5;
    p.setXYZ(i, p.getX(i) * 2 * (bot[0] + (top[0] - bot[0]) * k), y0 + (y1 - y0) * k, p.getZ(i) * 2 * (bot[1] + (top[1] - bot[1]) * k));
  }
  g.computeVertexNormals();
  return g;
}

/** A wheelie bin, local: its front +z, its foot at y 0, wheels and handle at its back. About 160 triangles. */
function bin(THREE: typeof T, out: Merge, m: T.Matrix4, body: T.Color, lid: T.Color): void {
  const black = new THREE.Color(0x1a1a1b).convertSRGBToLinear();
  const plastic: [number, number] = [0.55, 0];
  const { w, d, h } = BIN;
  // The body, wider at the top; its foot's grime in its colour (darker toward the ground).
  out.put(frustum(THREE, [w * 0.42, d * 0.4], [w * 0.48, d * 0.46], 0.012, h - 0.012), m, body, plastic, { shade: (p) => 0.55 + 0.45 * Math.min(1, p.y / 0.12) });
  const parts: [V, V, T.Color, [number, number]][] = [
    [[w * 1.04, 0.01, d * 0.98], [0, h - 0.005, 0.004], lid, plastic], // the lid, overhanging the front
    [[w * 0.86, 0.012, 0.006], [0, h - 0.016, d * 0.49 + 0.006], lid, plastic], // its front lip
    [[w * 0.86, 0.009, 0.009], [0, h - 0.02, -d / 2 - 0.006], body, plastic], // the handle
    [[0.008, 0.008, 0.012], [w * 0.38, h - 0.02, -d / 2 + 0.001], body, plastic],
    [[0.008, 0.008, 0.012], [-w * 0.38, h - 0.02, -d / 2 + 0.001], body, plastic],
    [[w * 0.8, 0.008, 0.008], [0, 0.019, -d * 0.4], black, [0.6, 0.4]], // the axle
    [[w * 0.5, 0.014, 0.012], [0, 0.007, d * 0.32], body, plastic], // the front foot
  ];
  for (const [s, c, col, rm] of parts) {
    const [g, l] = boxAt(THREE, s, c);
    out.put(g, m.clone().multiply(l), col, rm, { shade: () => (c[1] < 0.03 ? 0.6 : 1) });
  }
  for (const sx of [-1, 1]) {
    const wheel = new THREE.CylinderGeometry(0.019, 0.019, 0.012, 8).rotateZ(Math.PI / 2);
    out.put(wheel, m.clone().multiply(new THREE.Matrix4().makeTranslation(sx * w * 0.45, 0.019, -d * 0.4)), black, [0.8, 0]);
  }
}

/** A recycling box, open at the top, local: long side along x. About 30 triangles. */
function recyclingBox(THREE: typeof T, out: Merge, m: T.Matrix4, col: T.Color): void {
  const { w, d, h } = BOX;
  const t = 0.004;
  const sides: [V, V][] = [
    [[w, h, t], [0, h / 2, d / 2 - t / 2]],
    [[w, h, t], [0, h / 2, -d / 2 + t / 2]],
    [[t, h, d - 2 * t], [w / 2 - t / 2, h / 2, 0]],
    [[t, h, d - 2 * t], [-w / 2 + t / 2, h / 2, 0]],
  ];
  for (const [s, c] of sides) {
    const [g, l] = boxAt(THREE, s, c);
    out.put(g, m.clone().multiply(l), col, [0.6, 0], { shade: (p) => 0.6 + 0.4 * Math.min(1, (p.y + s[1] / 2) / s[1]) });
  }
  // What is in it, a little under the rim: newspaper and a bottle's green.
  const [g, l] = boxAt(THREE, [w - 2 * t, 0.004, d - 2 * t], [0, h - 0.022, 0]);
  out.put(g, m.clone().multiply(l), new THREE.Color(0x8d8a7e).convertSRGBToLinear(), [0.85, 0]);
  const [g2, l2] = boxAt(THREE, [0.03, 0.006, 0.016], [0.02, h - 0.018, -0.01]);
  out.put(g2, m.clone().multiply(l2), new THREE.Color(0x2c4a2c).convertSRGBToLinear(), [0.15, 0]);
}

/** A wall lantern after street_lamp_02's form: a wall plate, a scrolled bracket, a stem, a four-pane box wider at the top, a pyramid cap
 * and a finial. Local: the wall at z 0, out along +z. Unlit at dawn: its glass dark. About 190 triangles. */
function lantern(THREE: typeof T, out: Merge, m: T.Matrix4): void {
  const iron = new THREE.Color(0x1e2121).convertSRGBToLinear();
  const glass = new THREE.Color(0x14181a).convertSRGBToLinear();
  const IR: [number, number] = [0.5, 0.35];
  const at = (g: T.BufferGeometry, l: T.Matrix4, col = iron, rm = IR): void => out.put(g, m.clone().multiply(l), col, rm);
  const B = (s: V, c: V, rx = 0): void => {
    const l = new THREE.Matrix4().makeTranslation(...c).multiply(new THREE.Matrix4().makeRotationX(rx));
    at(new THREE.BoxGeometry(...s), l);
  };
  const reach = 0.105;
  B([0.026, 0.06, 0.006], [0, 0, 0.003]); // the wall plate
  B([0.008, 0.008, reach], [0, 0.004, reach / 2]); // the arm
  B([0.006, 0.006, 0.075], [0, -0.016, 0.034], Math.atan2(0.034, 0.06)); // the strut under it, its foot on the wall plate
  at(new THREE.TorusGeometry(0.011, 0.0022, 4, 6).rotateY(Math.PI / 2), new THREE.Matrix4().makeTranslation(0, -0.004, 0.032)); // the scroll
  at(new THREE.CylinderGeometry(0.0045, 0.006, 0.028, 6, 1, true), new THREE.Matrix4().makeTranslation(0, 0.022, reach)); // the stem
  // The lantern's box: four panes of dark glass between iron posts, its floor and its rim.
  const [y0, y1, b0, b1] = [0.036, 0.1, 0.016, 0.026];
  at(frustum(THREE, [b0, b0], [b1, b1], y0, y1), new THREE.Matrix4().makeTranslation(0, 0, reach), glass, [0.08, 0]);
  const len = Math.hypot(y1 - y0, (b1 - b0) * Math.SQRT2);
  for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
    const mid = new THREE.Vector3(sx * (b0 + b1) / 2, (y0 + y1) / 2, sz * (b0 + b1) / 2 + reach);
    const dir = new THREE.Vector3(sx * (b1 - b0), y1 - y0, sz * (b1 - b0)).normalize();
    const l = new THREE.Matrix4().compose(mid, new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir), new THREE.Vector3(1, 1, 1));
    at(new THREE.BoxGeometry(0.0035, len, 0.0035), l);
  }
  B([b0 * 2 + 0.006, 0.006, b0 * 2 + 0.006], [0, y0 - 0.002, reach]); // its floor
  B([b1 * 2 + 0.008, 0.006, b1 * 2 + 0.008], [0, y1 + 0.003, reach]); // its rim
  at(new THREE.ConeGeometry(b1 * 1.45, 0.03, 4, 1).rotateY(Math.PI / 4), new THREE.Matrix4().makeTranslation(0, y1 + 0.021, reach)); // the cap
  at(new THREE.ConeGeometry(0.005, 0.02, 6, 1), new THREE.Matrix4().makeTranslation(0, y1 + 0.046, reach)); // the finial
}

/** A downpipe's shoe: a short bend that throws the water off the wall, at the pipe's foot. Local: the wall at z 0, out along +z. */
function shoe(THREE: typeof T, out: Merge, m: T.Matrix4): void {
  const iron = new THREE.Color(0x2c302f).convertSRGBToLinear();
  const g = new THREE.CylinderGeometry(0.011, 0.012, 0.03, 6, 1, true);
  out.put(g, m.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0.019, 0.026).multiply(new THREE.Matrix4().makeRotationX(-0.8))), iron, [0.5, 0.3], { uv: PLATE_UV.white as unknown as [number, number] });
}

/** A boot scraper by a door: two iron posts and a blade between them. */
function scraper(THREE: typeof T, out: Merge, m: T.Matrix4): void {
  const iron = new THREE.Color(0x1d1f1f).convertSRGBToLinear();
  for (const [s, c] of [
    [[0.004, 0.026, 0.004], [-0.012, 0.013, 0.012]],
    [[0.004, 0.026, 0.004], [0.012, 0.013, 0.012]],
    [[0.028, 0.003, 0.0035], [0, 0.017, 0.012]],
  ] as [V, V][]) {
    const [g, l] = boxAt(THREE, s, c);
    out.put(g, m.clone().multiply(l), iron, [0.45, 0.4], { uv: PLATE_UV.white as unknown as [number, number] });
  }
}

/** A quad on a face: middle c (local), its width and height, a uv rectangle [u0, v0, du, dv]. */
function quad(THREE: typeof T, w: number, h: number, uv: readonly [number, number, number, number]): T.BufferGeometry {
  const g = new THREE.PlaneGeometry(w, h);
  const a = g.getAttribute("uv") as T.BufferAttribute;
  for (let i = 0; i < a.count; i++) a.setXY(i, uv[0] + a.getX(i) * uv[2], uv[1] + a.getY(i) * uv[3]);
  return g;
}

/** The trashbag (bars/02-letter/props/trashbag.glb), as loaded. */
export type PropAssets = { bag: T.BufferGeometry; bagMaps: { map: T.Texture | null; normalMap: T.Texture | null } };

export type Props = { group: T.Group; meshes: Record<"bins" | "lamps" | "bags" | "plates" | "cards", T.Mesh>; plan: PropPlan };

/** Every lane prop, one mesh per surface (pics: Bin, Lantern, BinBag, Plate, Weeds): bins, lanterns and bags cast into the dawn's sun
 * shadow; the rest do not. */
export function makeProps(THREE: typeof T, plan: PropPlan, pics: Pictures, assets: PropAssets): Props {
  const lin = (hex: number): T.Color => new THREE.Color(hex).convertSRGBToLinear();
  // Bins and recycling boxes.
  const solid = new Merge(THREE);
  for (const b of plan.bins) bin(THREE, solid, place(THREE, b.at, b.turn), lin(b.body), lin(b.lid));
  for (const b of plan.boxes) recyclingBox(THREE, solid, place(THREE, b.at, b.turn), lin(b.col));
  // Lanterns: local +z out of the wall.
  const iron = new Merge(THREE);
  const big = new THREE.Matrix4().makeScale(LAMP_SCALE, LAMP_SCALE, LAMP_SCALE);
  for (const l of plan.lamps) lantern(THREE, iron, place(THREE, l.at, l.out > 0 ? Math.PI / 2 : -Math.PI / 2).multiply(big));
  // Bags.
  const bagGeo = new Merge(THREE);
  const bp = assets.bag.getAttribute("position") as T.BufferAttribute;
  const v = new THREE.Vector3();
  for (const b of plan.bags) {
    const l = new THREE.Matrix4().makeRotationX(b.tip).scale(new THREE.Vector3(BAG_SCALE, BAG_SCALE * b.squash, BAG_SCALE));
    // Tipped, a bag's lowest fold would sink under the ground: lift it so that fold rests on it.
    let low = Infinity;
    for (let i = 0; i < bp.count; i++) low = Math.min(low, v.fromBufferAttribute(bp, i).applyMatrix4(l).y);
    l.premultiply(new THREE.Matrix4().makeTranslation(0, -low, 0));
    bagGeo.put(assets.bag, place(THREE, b.at, b.turn, l), new THREE.Color(1, 1, 1), [0.4, 0]);
  }
  // Plates, numbers, shoes and the scraper: the plate picture (the white patch for the plain iron).
  const flat = new Merge(THREE);
  const wall = (at: V, out: number): T.Matrix4 => place(THREE, at, out > 0 ? Math.PI / 2 : -Math.PI / 2);
  for (const s of plan.shoes) shoe(THREE, flat, wall(s.at, s.out));
  scraper(THREE, flat, wall(plan.scraper.at, plan.scraper.out));
  {
    // The name plate: enamel, 0.8 m by 0.2, a centimetre off the wall, its edge dark.
    if (plan.plate) {
      const m = wall(plan.plate.at, plan.plate.out);
      flat.put(quad(THREE, 0.16, 0.04, PLATE_UV.name), m.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, 0.0025)), new THREE.Color(1, 1, 1), [0.35, 0]);
      const [g, l] = boxAt(THREE, [0.162, 0.042, 0.002], [0, 0, 0.0012]);
      flat.put(g, m.clone().multiply(l), lin(0x3a3a38), [0.5, 0.2], { uv: PLATE_UV.white as unknown as [number, number] });
    }
    // The house number beside 125's door: brass.
    const n = plan.number;
    flat.put(quad(THREE, 0.026, 0.026, PLATE_UV.num(PLATE_UV.nums[n.num]!)), wall(n.at, n.out).multiply(new THREE.Matrix4().makeTranslation(0, 0, 0.0015)), lin(0xb08a42), [0.35, 0.8]);
  }
  // Each bin's number on its front, painted white, just off the plastic (the front leans out with the body's taper).
  for (const b of plan.bins) {
    if (!b.num) continue;
    const lean = Math.atan2(BIN.d * 0.06 / 2, BIN.h);
    const l = new THREE.Matrix4().makeTranslation(0, 0.15, BIN.d * 0.45 + 0.0016).multiply(new THREE.Matrix4().makeRotationX(-lean));
    flat.put(quad(THREE, 0.036, 0.036, PLATE_UV.num(PLATE_UV.nums[b.num]!)), place(THREE, b.at, b.turn, l), new THREE.Color(0.8, 0.8, 0.78), [0.6, 0]);
  }
  // Cards: crossed pairs for the tufts (their foot darker), flat ones for the scatter.
  const cards = new Merge(THREE);
  for (const t of plan.tufts) {
    const c = ATLAS[t.cell]!;
    const w = (t.h * c[2]) / c[3];
    for (const turn of [t.turn, t.turn + Math.PI / 2]) {
      const g = quad(THREE, w, t.h, c).translate(0, t.h / 2, 0);
      // Lit as foliage: the normal leans up, the same on both faces (coded.ts propMaterial, cards).
      const nn = g.getAttribute("normal") as T.BufferAttribute;
      for (let i = 0; i < nn.count; i++) nn.setXYZ(i, 0, 0.85, 0.53);
      cards.put(g, place(THREE, t.at, turn), new THREE.Color(...t.tint), [0.8, 0], { shade: (p) => 0.45 + 0.55 * Math.min(1, p.y / t.h / 0.6) });
    }
  }
  for (const s of plan.scatter) {
    const c = ATLAS[s.cell]!;
    const g = quad(THREE, s.s, s.s, c).rotateX(-Math.PI / 2);
    cards.put(g, place(THREE, s.at, s.turn), new THREE.Color(...s.tint), [0.75, 0]);
  }
  const group = new THREE.Group();
  group.name = "props";
  const mesh = (m: Merge, mat: string, cast: boolean): T.Mesh => {
    const o = new THREE.Mesh(m.geometry(), pics.of(mat));
    o.castShadow = cast;
    o.receiveShadow = true;
    o.name = mat;
    group.add(o);
    return o;
  };
  const meshes = {
    bins: mesh(solid, "Bin", true),
    lamps: mesh(iron, "Lantern", true),
    bags: mesh(bagGeo, "BinBag", true),
    plates: mesh(flat, "Plate", false),
    cards: mesh(cards, "Weeds", false),
  };
  const bagMat = meshes.bags.material as T.MeshStandardMaterial;
  if (assets.bagMaps.map && !bagMat.map) {
    bagMat.map = assets.bagMaps.map;
    bagMat.normalMap = assets.bagMaps.normalMap;
  }
  return { group, meshes, plan };
}

/** The end wall's coping top and the street's levels, for tests. */
export const PROP_LEVELS = { sett: STREET_Y + 0.09, pave: STREET_Y + 0.13, yard: YARD_Y, cope: MOUTH[1] + 1.09, copeFoot: COPE_Y } as const;

// ---- above the street: aerials, dishes, cowls, wires and washing lines ----
// Seen from the roofs at 9 to 16 s and across the lane and its closes at 15.9 to 22 s. Everything is hand-built here: at the distances
// they are seen an aerial's elements and a wire are under a pixel wide, so they are drawn as ribbons that face the camera, at least
// about a pixel wide, their alpha the share of that width the real one fills (coded.ts wireMaterial); never as GL lines. The dishes,
// the cowls and the small iron are solids; the washing is cloth hung from its line. Every piece is placed from the town's layout and a
// hash of its house's index, never a random draw. Units are the town's (1 unit about 5 m).

/** A ribbon: a polyline (world points), its real width (world units) and its colour (sRGB). Wires sag through 32 segments. */
export type Rod = { pts: V[]; w: number; col: number; low?: boolean };
/** The wires in the lane (the telephone wires across it and the washing lines in the close): all that can be seen of the roof props
 * once the camera is down in the lane, below the end wall's top. */
export const inLane = (k: string): boolean => k === "X1" || k === "X3" || k.startsWith("C");
/** A stack in the world: its house (-1: the landing house's chimney), its middle at its top (the cap's underside), its half extents
 * across x and z, its cap's top and its pots (each pot's top middle, its top radius and its height). */
export type StackAt = { i: number; k: number; mid: V; half: [number, number]; capTop: number; pots: { at: V; r: number; h: number }[] };
export type AerialAt = { k: string; stack: StackAt; corner: [number, number]; foot: number; top: number; aim: V; vertical: boolean; n: number; boom: number; band3: boolean };
export type DishAt = { k: string; i: number; at: V; out: V };
export type CowlAt = { at: V; r: number; kind: 0 | 1 };
/** A wire between two anchors (each on a wall or a stack's face), its sag at its middle, width and colour; `wall` the anchors' outward
 * normals (a bracket stands out of each). */
export type WireAt = { k: string; a: V; b: V; sag: number; w: number; col: number; out: [V, V] };
export type ClothAt = { line: number; u0: number; u1: number; h: number; col: number; fold: number };
export type RoofPlan = { stacks: StackAt[]; aerials: AerialAt[]; dishes: DishAt[]; cowls: CowlAt[]; wires: WireAt[]; lines: WireAt[]; cloths: ClothAt[] };

const norm = (v: V): V => {
  const l = Math.hypot(...v);
  return [v[0] / l, v[1] / l, v[2] / l];
};
/** Where the town's aerials point (its transmitter, across the firth) and where its dishes face (the satellite, low in the south-east of
 * the town's frame): one way each, a few degrees' scatter, as in any street. */
export const AIM = { aerial: norm([-0.33, 0, -0.94]), dish: norm([0.62, 0, 0.78]) } as const;
/** How much of the town carries roof props: rows 6 to 17 of the old grid (z about -21 to -49, the roofs seen from 9 to 16 s). */
export const ROOF_ROWS = [6, 17] as const;
/** About one house in three carries an aerial; one pot in eight a cowl. AERIAL_SALT is the hash's salt for the aerials: of the salts
 * tried, the one whose third falls evenly over the stacks in frame within 18 of the camera at 9.5, 10, 11, 12 and 13 s (0.31 to 0.35 of
 * them at each), so the near skyline never goes bare or crowded. */
export const AERIAL_SHARE = 0.33;
export const AERIAL_SALT = 206;
export const COWL_SHARE = 0.125;
/** A wire's segments. */
export const WIRE_SEGS = 32;

/** Every standing house's stacks in the world (houses.ts STACKS through its matrix), and the landing house's chimney. */
export function stacksOf(THREE: typeof T, houses: readonly HouseAt[]): StackAt[] {
  const out: StackAt[] = [];
  for (const h of houses) {
    if (!h.stand) continue;
    // `?look=real`: a cell's houses carry their own stacks (oldtown.ts).
    if (h.units) {
      h.units.flatMap((u) => u.stacks).forEach((q, k) => {
        const u = h.units!.find((w) => w.stacks.includes(q))!;
        const at = (o: number): [number, number] => placeOf(u, q.x + (q.alongZ ? 0 : o), q.z + (q.alongZ ? o : 0));
        const pots = q.pots.filter((p) => p[1] > 0).map(([o, ph, r]) => ({ at: [at(o)[0], q.y1 + 0.02 + ph, at(o)[1]] as V, r, h: ph }));
        out.push({ i: h.i, k, mid: [at(0)[0], q.y1, at(0)[1]], half: [q.hx, q.hz], capTop: q.y1 + 0.024, pots });
      });
      continue;
    }
    const m = houseMatrix(THREE, h);
    const swap = Math.abs(Math.sin(h.turn)) > 0.5;
    STACKS[h.type]!.forEach((s, k) => {
      const mid = new THREE.Vector3(s.at[0], s.y1, s.at[1]).applyMatrix4(m);
      const hx = (s.size[0] / 2) * h.w * h.sx;
      const hz = (s.size[1] / 2) * h.w * h.sz;
      const capTop = h.top + (s.y1 + STACK_CAP) * h.w * h.sy;
      const pots = potOffsets(s).map((o, j) => {
        const ph = POT.h[j % 2]!;
        const p = new THREE.Vector3(s.at[0] + (s.alongZ ? 0 : o), s.y1 + STACK_CAP + ph, s.at[1] + (s.alongZ ? o : 0)).applyMatrix4(m);
        return { at: [p.x, p.y, p.z] as V, r: POT.r * h.w * (h.sx + h.sz) / 2, h: ph * h.w * h.sy };
      });
      out.push({ i: h.i, k, mid: [mid.x, mid.y, mid.z], half: swap ? [hz, hx] : [hx, hz], capTop, pots });
    });
  }
  const { size, base } = LANDING_CHIMNEY;
  const top = base[1] + size[1];
  // shapes.ts chimney: the cap is 0.06 of the stack's height, centred on its top; two pots 0.22 of its depth off its middle along z.
  out.push({
    i: -1,
    k: 0,
    mid: [base[0], top, base[2]],
    half: [size[0] / 2, size[2] / 2],
    capTop: top + size[1] * 0.03,
    pots: [-0.22, 0.22].map((dz) => ({ at: [base[0], base[1] + size[1] * 1.23, base[2] + dz * size[2]] as V, r: size[0] * 0.16, h: size[1] * 0.22 })),
  });
  return out;
}

/** A house's long wall (its eaves' wall, local face +x or -x) in the world: a point on it (local y, along z) and its outward normal. */
function wallPoint(THREE: typeof T, h: HouseAt, face: 1 | -1, y: number, along: number): { at: V; out: V } {
  const hx = h.type === 2 ? 0.35 : 0.5;
  const p = new THREE.Vector3(face * hx, y, along).applyMatrix4(houseMatrix(THREE, h));
  const n = new THREE.Vector3(face, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), h.turn);
  return { at: [p.x, p.y, p.z], out: [n.x, 0, n.z] };
}

/** Where everything above the street stands: from the town's layout (its stacks, its walls) and a hash of each house's index. */
export function roofPlan(THREE: typeof T, houses: readonly HouseAt[]): RoofPlan {
  const stacks = stacksOf(THREE, houses);
  const byHouse = (i: number, k = 0): StackAt => {
    const s = stacks.find((x) => x.i === i && x.k === k);
    if (!s) throw new Error("bar 02: no stack on house " + i);
    return s;
  };
  const inRows = (i: number): boolean => {
    const h = houses[i];
    return !!h && h.row >= ROOF_ROWS[0] && h.row <= ROOF_ROWS[1];
  };
  const turnBy = (v: V, a: number): V => [v[0] * Math.cos(a) - v[2] * Math.sin(a), 0, v[0] * Math.sin(a) + v[2] * Math.cos(a)];
  // Aerials: A1 on the landing house's chimney, at its corner toward the camera's way in; A2 on house 90's; then about a third of the
  // stacks in the rows seen from the roofs, by a hash of the house. One per house at most, on one of its stacks, lashed at a corner.
  const aerials: AerialAt[] = [];
  const aerial = (k: string, s: StackAt, salt: number, corner?: [number, number]): void => {
    const q = s.i * 4 + s.k;
    const c: [number, number] = corner ?? [propHash(q, salt + 1) < 0.5 ? -1 : 1, propHash(q, salt + 2) < 0.5 ? -1 : 1];
    const tall = s.i < 0 ? 0.3 : 0.2 + 0.1 * propHash(q, salt + 3);
    // Two in five are the older VHF arrays left up beside the UHF ones: fewer, longer elements (three-quarters of a metre), wider apart.
    const band3 = s.i >= 0 && propHash(q, salt + 8) < 0.4;
    aerials.push({
      k,
      stack: s,
      corner: c,
      foot: s.mid[1] - (s.i < 0 ? 0.45 : 0.16),
      top: s.capTop + (s.i < 0 ? 0.62 : tall + 0.12),
      aim: turnBy(AIM.aerial, (propHash(q, salt + 4) - 0.5) * 0.16),
      vertical: s.i >= 0 && propHash(q, salt + 5) < 0.22,
      n: s.i < 0 ? 10 : band3 ? 3 + Math.floor(propHash(q, salt + 6) * 3) : 6 + Math.floor(propHash(q, salt + 6) * 5),
      boom: s.i < 0 ? 0.3 : band3 ? 0.26 + 0.08 * propHash(q, salt + 7) : 0.2 + 0.08 * propHash(q, salt + 7),
      band3,
    });
  };
  aerial("A1", byHouse(-1), 40, [1, 1]);
  aerial("A2", byHouse(90), 40);
  // House 89 never carries one: the camera passes about a metre over its stack at 12.3 to 12.8 s, and a mast there would be its nearest.
  for (const h of houses) {
    if (!h.stand || h.i === 89 || h.i === 90 || !inRows(h.i) || Math.abs(h.x - 0.4) > 9) continue;
    if (propHash(h.i, AERIAL_SALT) >= AERIAL_SHARE) continue;
    const n = h.units ? stacks.filter((s) => s.i === h.i).length : STACKS[h.type]!.length;
    if (n > 0) aerial("A" + h.i, byHouse(h.i, Math.floor(propHash(h.i, 42) * n)), 43);
  }
  // Dishes: on the upper walls that face the satellite, between two windows of a storey; S1 on 99's lane face. About eight.
  const dishes: DishAt[] = [];
  const dishOn = (k: string, h: HouseAt, face: 1 | -1, storey: number, at?: number): void => {
    const g = TOWN_GRID;
    // `?look=real`: under the eaves at the end of the cell's first house.
    if (h.units) {
      const u = h.units[0];
      if (!u || u.turn !== undefined) return;
      const out = Math.cos(h.turn) * face > 0 ? 1 : -1;
      dishes.push({ k, i: h.i, at: [out > 0 ? u.x1 : u.x0, u.eaves - 0.2, u.z1 - 0.07], out: [out, 0, 0] });
      return;
    }
    const y = g.top - g.storeys[h.type] * (storey + 0.5);
    const along = at ?? (h.type === 4 ? 0.15 * (propHash(h.i, 52) < 0.5 ? -1 : 1) : 0);
    const w = wallPoint(THREE, h, face, y, along);
    dishes.push({ k, i: h.i, ...w });
  };
  const h99 = houses[99]!;
  // S1 sits beside the lane front's downpipe (houses.ts laneFronts puts one between its two bays, mid-face), not on it.
  dishOn("S1", h99, wallPoint(THREE, h99, 1, 0, 0).out[0] > 0 ? 1 : -1, 5, 0.12);
  for (const h of houses) {
    if (!h.stand || h.i === 99 || !inRows(h.i) || h.row > 14 || Math.abs(h.x - 0.4) > 8 || propHash(h.i, 51) > 0.2) continue;
    for (const face of [1, -1] as const) {
      const w = wallPoint(THREE, h, face, 0, 0);
      if (w.out[0] * AIM.dish[0] + w.out[2] * AIM.dish[2] < 0.5) continue;
      dishOn("S" + h.i, h, face, 1 + Math.floor(propHash(h.i, 53) * 2));
    }
  }
  // Cowls on about one pot in five, in the rows seen from the roofs; the landing chimney's far pot.
  const cowls: CowlAt[] = [];
  for (const s of stacks) {
    if (s.i >= 0 && (!inRows(s.i) || Math.abs(s.mid[0] - 0.4) > 10)) continue;
    s.pots.forEach((p, j) => {
      const q = (s.i * 4 + s.k) * 8 + j;
      if (s.i < 0 ? j !== 0 : propHash(q, 61) >= COWL_SHARE) return;
      cowls.push({ at: p.at, r: p.r, kind: s.i < 0 || propHash(q, 62) < 0.6 ? 0 : 1 });
    });
  }
  // Wires. X2 between the stacks of 89 and 90 (a telephone drop, stack to stack); a few more between neighbouring stacks in the rows
  // seen from the roofs, by a hash of the pair; and the two telephone wires across the lane, wall to wall over the string course.
  const BLACK = 0x161718;
  const wires: WireAt[] = [];
  const face = (s: StackAt, toward: V, y: number): { at: V; out: V } => {
    // The point on the stack's face toward `toward`, at height y.
    const dx = toward[0] - s.mid[0];
    const dz = toward[2] - s.mid[2];
    const alongX = Math.abs(dx) / s.half[0] > Math.abs(dz) / s.half[1];
    const out: V = alongX ? [Math.sign(dx), 0, 0] : [0, 0, Math.sign(dz)];
    return { at: [s.mid[0] + out[0] * s.half[0], y, s.mid[2] + out[2] * s.half[1]], out };
  };
  const stackWire = (k: string, s: StackAt, t: StackAt, ya: number, yb: number, sag: number): void => {
    const a = face(s, t.mid, ya);
    const b = face(t, s.mid, yb);
    wires.push({ k, a: a.at, b: b.at, sag, w: 0.0024, col: BLACK, out: [a.out, b.out] });
  };
  const s89 = byHouse(89);
  const s90 = byHouse(90);
  stackWire("X2", s90, s89, s90.mid[1] - 0.08, s89.mid[1] - 0.06, 0.07);
  // X2 runs along the foot of the frame at 9 to 10 s (89's stack is below it); X4 carries the sag there instead, over the close from 99's
  // stack to 111's, mid-frame on the left from 9.3 to 10.5 s and over the washing in the close after.
  const s99 = byHouse(99);
  const s111 = byHouse(111);
  stackWire("X4", s99, s111, s99.mid[1] - 0.07, s111.mid[1] - 0.09, 0.09);
  const near = stacks.filter((s) => s.i >= 0 && s.k === 0 && inRows(s.i) && Math.abs(s.mid[0] - 0.4) < 8 && s.i !== 89 && s.i !== 90 && s.i !== 99 && s.i !== 111);
  for (const s of near) {
    const t = near.find((u) => u.i === s.i + 1 && houses[u.i]!.row === houses[s.i]!.row);
    if (!t || houses[s.i]!.row > 13 || propHash(s.i, 71) >= 0.3) continue;
    const d = Math.hypot(t.mid[0] - s.mid[0], t.mid[2] - s.mid[2]);
    if (d > 3.2 || d < 1) continue;
    // Between two stacks of about one height only: the old town's roofs step, and a wire would run through the higher one.
    if (houses[s.i]!.units && Math.abs(s.mid[1] - t.mid[1]) > 0.3) continue;
    stackWire("X" + s.i, s, t, s.mid[1] - 0.06 - 0.06 * propHash(s.i, 72), t.mid[1] - 0.06 - 0.06 * propHash(s.i, 73), 0.03 * d);
  }
  const faces = laneFaces(THREE, houses);
  const lf = (i: number): LaneFace => face_(faces, i);
  const across = (k: string, a: LaneFace, b: LaneFace, z: number, y: number, sag: number): void => {
    wires.push({ k, a: [a.x + a.out * 0.004, y + sag * 0.6, z], b: [b.x + b.out * 0.004, y + sag * 0.5, z], sag, w: 0.0026, col: BLACK, out: [[a.out, 0, 0], [b.out, 0, 0]] });
  };
  across("X1", lf(123), lf(125), -32, -7.85, 0.06);
  across("X3", lf(135), lf(137), -33.6, -7.6, 0.05);
  // The washing lines across the close between 99 and 111, gable to gable, a little over head height, with the washing on them.
  const h111 = houses[111]!;
  const za = h99.z - 0.5 * h99.w * h99.sz;
  const zb = h111.z + 0.5 * h111.w * h111.sz;
  const lines: WireAt[] = [-5.0, -5.6].map((x, j) => ({ k: "C" + (j + 1), a: [x, YARD_Y + 0.5 - 0.02 * j, za] as V, b: [x, YARD_Y + 0.5 - 0.02 * j, zb] as V, sag: 0.035 + 0.01 * j, w: 0.0016, col: 0xb9b7b0, out: [[0, 0, -1], [0, 0, 1]] as [V, V] }));
  const cloths: ClothAt[] = [
    { line: 0, u0: 0.1, u1: 0.33, h: 0.11, col: 0x55657a, fold: 0.3 },
    { line: 0, u0: 0.37, u1: 0.52, h: 0.08, col: 0xa69e8c, fold: 0.6 },
    { line: 0, u0: 0.58, u1: 0.84, h: 0.12, col: 0x6b3f3a, fold: 0.1 },
    { line: 1, u0: 0.15, u1: 0.36, h: 0.1, col: 0x8a8580, fold: 0.8 },
    { line: 1, u0: 0.45, u1: 0.6, h: 0.07, col: 0x5d6a58, fold: 0.5 },
  ];
  return { stacks, aerials, dishes, cowls, wires, lines, cloths };
}
const face_ = (faces: LaneFace[], i: number): LaneFace => face(faces, i);

/** A wire's points: a catenary (cosh) from a to b, `sag` below the chord at its middle, WIRE_SEGS segments. */
export function sagging(a: V, b: V, sag: number, n = WIRE_SEGS): V[] {
  // y = c (cosh((s - 1/2) / k) - cosh(1 / 2k)) along s in 0..1 with c chosen so the middle is `sag` under the chord: k sets its shape.
  const k = 0.6;
  const c0 = Math.cosh(0.5 / k);
  const pts: V[] = [];
  for (let i = 0; i <= n; i++) {
    const s = i / n;
    const dip = (sag * (Math.cosh((s - 0.5) / k) - c0)) / (c0 - 1);
    pts.push([a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s + dip, a[2] + (b[2] - a[2]) * s]);
  }
  return pts;
}

const add3 = (a: V, b: V, k = 1): V => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const cross3 = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** Every ribbon above the street: the aerials' masts, booms, elements, lashings and cables, every wire and the washing lines. */
export function roofRods(plan: RoofPlan): Rod[] {
  const rods: Rod[] = [];
  const ALU = 0x9a9d9e;
  const STEEL = 0x6e7173;
  const COAX = 0x2a2826;
  for (const a of plan.aerials) {
    const s = a.stack;
    const big = s.i < 0 ? 1.25 : 1;
    // The mast at the stack's corner, a hand off it; two lashing wires round the stack. Tubes are drawn about 1.25 times their real width
    // (a 45 mm mast, 12 mm elements) so the arrays read against the fog; the ribbon's coverage keeps them as thin as that on screen.
    const mx = s.mid[0] + a.corner[0] * (s.half[0] + 0.012);
    const mz = s.mid[2] + a.corner[1] * (s.half[1] + 0.012);
    rods.push({ pts: [[mx, a.foot, mz], [mx, a.top, mz]], w: 0.009 * big, col: STEEL });
    for (const y of [a.foot + 0.03, a.foot + (s.i < 0 ? 0.3 : 0.12)]) {
      const [hx, hz] = [s.half[0] + 0.002, s.half[1] + 0.002];
      const [cx, cz] = [s.mid[0], s.mid[2]];
      rods.push({ pts: [[cx - hx, y, cz - hz], [cx + hx, y, cz - hz], [cx + hx, y, cz + hz], [cx - hx, y, cz + hz], [cx - hx, y, cz - hz]], w: 0.0018, col: STEEL });
      rods.push({ pts: [[cx + a.corner[0] * hx, y, cz + a.corner[1] * hz], [mx, y, mz]], w: 0.003, col: STEEL });
    }
    // The yagi: its boom along the aim, the reflector behind the mast, the dipole just in front, the directors on out.
    const d = a.aim;
    const side: V = [-d[2], 0, d[0]];
    const yb = a.top - 0.035 * big;
    const at = (u: number, up = 0): V => [mx + d[0] * u, yb + up, mz + d[2] * u];
    const back = -0.05 * big;
    rods.push({ pts: [at(back), at(a.boom * big)], w: 0.005 * big, col: ALU });
    const ew = (a.band3 ? 0.003 : 0.0024) * big;
    const el = (u: number, len: number): void => {
      if (a.vertical) rods.push({ pts: [at(u, -len / 2), at(u, len / 2)], w: ew, col: ALU });
      else rods.push({ pts: [add3(at(u), side, -len / 2), add3(at(u), side, len / 2)], w: ew, col: ALU });
    };
    if (a.band3) {
      // A VHF array: one long reflector, a folded dipole and a few directors, each about 0.15 across.
      el(back + 0.005, 0.16);
      el(0.03, 0.15);
      for (let i = 0; i < a.n; i++) el(0.03 + ((a.boom - 0.04) * (i + 1)) / a.n, 0.14 - 0.008 * i);
      const c0 = add3(at(0.03), [0, -0.012, 0]);
      rods.push({ pts: [c0, [mx, yb - 0.03, mz], [mx, a.foot + 0.01, mz], [mx, s.mid[1] - 0.3, mz]], w: 0.0016, col: COAX });
      continue;
    }
    // The reflector: three rods on a short spine, wider than the rest.
    const rl = 0.075 * big;
    for (const off of [-0.022, 0, 0.022]) {
      const c = at(back + 0.005, a.vertical ? 0 : off * big);
      if (a.vertical) rods.push({ pts: [add3(add3(c, side, off * big), [0, 1, 0], -rl / 2), add3(add3(c, side, off * big), [0, 1, 0], rl / 2)], w: 0.0024 * big, col: ALU });
      else rods.push({ pts: [add3(c, side, -rl / 2), add3(c, side, rl / 2)], w: 0.0024 * big, col: ALU });
    }
    rods.push({ pts: a.vertical ? [add3(at(back + 0.005), side, -0.022 * big), add3(at(back + 0.005), side, 0.022 * big)] : [at(back + 0.005, -0.022 * big), at(back + 0.005, 0.022 * big)], w: 0.003 * big, col: ALU });
    el(0.02 * big, 0.062 * big); // the dipole
    for (let i = 0; i < a.n; i++) el((0.045 + ((a.boom - 0.05) * (i + 0.5)) / a.n) * big, (0.052 - (0.012 * i) / a.n) * big);
    // The cable: from the dipole down the mast and the stack's face to the slates.
    const c0 = add3(at(0.02 * big), [0, -0.012, 0]);
    rods.push({ pts: [c0, [mx, yb - 0.03, mz], [mx, a.foot + 0.01, mz], [mx, s.mid[1] - (s.i < 0 ? 0.6 : 0.3), mz]], w: 0.0016 * big, col: COAX });
  }
  for (const w of [...plan.wires, ...plan.lines]) {
    // Each end on a short bracket out of its wall or stack.
    const a = add3(w.a, w.out[0], 0.012);
    const b = add3(w.b, w.out[1], 0.012);
    const low = inLane(w.k);
    rods.push({ pts: sagging(a, b, w.sag), w: w.w, col: w.col, low });
    rods.push({ pts: [w.a, a], w: 0.003, col: STEEL, low });
    rods.push({ pts: [w.b, b], w: 0.003, col: STEEL, low });
  }
  // The telephone wire on 125 runs on down its wall a little way, to its box.
  const x1 = plan.wires.find((w) => w.k === "X1");
  if (x1) rods.push({ pts: [x1.b, add3(x1.b, [0, -0.2, 0])], w: 0.0022, col: 0x161718, low: true });
  // The lane's rods last, so the lane can draw them alone (makeRoofProps laneOnly).
  return [...rods.filter((r) => !r.low), ...rods.filter((r) => r.low)];
}

/** A ribbon geometry from rods: each polyline a strip, two vertices a point (its tangent the mean of its two segments'), their side (-1,
 * 1) and the rod's real width, its colour (linear). coded.ts wireMaterial turns each strip to face the camera, at least uMinPx wide. */
export function rodGeometry(THREE: typeof T, rods: readonly Rod[]): T.BufferGeometry {
  const pos: number[] = [];
  const dir: number[] = [];
  const side: number[] = [];
  const col: number[] = [];
  const index: number[] = [];
  const c = new THREE.Color();
  for (const r of rods) {
    c.setHex(r.col).convertSRGBToLinear();
    const base = pos.length / 3;
    const n = r.pts.length;
    r.pts.forEach((p, i) => {
      const a = r.pts[Math.max(i - 1, 0)]!;
      const b = r.pts[Math.min(i + 1, n - 1)]!;
      const t = norm([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
      for (const sd of [-1, 1]) {
        pos.push(...p);
        dir.push(...t);
        side.push(sd, r.w);
        col.push(c.r, c.g, c.b);
      }
      if (i > 0) {
        const q = base + 2 * i;
        index.push(q - 2, q - 1, q, q - 1, q + 1, q);
      }
    });
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("rodDir", new THREE.Float32BufferAttribute(dir, 3));
  g.setAttribute("rodSide", new THREE.Float32BufferAttribute(side, 2));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(new Array(pos.length).fill(0).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(index);
  g.computeBoundingSphere();
  return g;
}

/** A dish on its wall: an offset-feed dish (a shallow paraboloid, a little taller than wide) on an arm out of a wall plate, its LNB on
 * its own arm in front and below. It faces the satellite (AIM.dish), its face near vertical as such dishes stand. About 100 triangles. */
function dish(THREE: typeof T, out: Merge, d: DishAt): void {
  const R = 0.05;
  const f = 0.06;
  const face = norm([AIM.dish[0], 0.06, AIM.dish[2]]);
  const z = new THREE.Vector3(...face);
  const x = new THREE.Vector3(0, 1, 0).cross(z).normalize();
  const y = z.clone().cross(x);
  const mid = add3(add3(d.at, d.out, 0.075), [0, 0.01, 0]);
  const m = new THREE.Matrix4().makeBasis(x, y, z).setPosition(...mid);
  const pts = [0, 0.55, 1].map((k) => new THREE.Vector2(R * k, ((R * k) ** 2) / (4 * f)));
  const g = new THREE.LatheGeometry(pts, 12).rotateX(Math.PI / 2).scale(1, 1.12, 1);
  const white = new THREE.Color(0x9fa29e).convertSRGBToLinear();
  out.put(g, m, white, [0.55, 0.05], { shade: (p) => 0.75 + 0.25 * Math.min(1, (p.y + R) / (2 * R)) });
  const grey = new THREE.Color(0x3b3e40).convertSRGBToLinear();
  const iron = new THREE.Color(0x5b5e5f).convertSRGBToLinear();
  const boxAt2 = (s: V, c: V, col: T.Color, rot?: T.Matrix4): void => {
    const l = new THREE.Matrix4().makeTranslation(...c);
    if (rot) l.multiply(rot);
    out.put(new THREE.BoxGeometry(...s), m.clone().multiply(l), col, [0.5, 0.3]);
  };
  // The LNB on its arm, below the dish's middle and out in front of it.
  const lnb: V = [0, -0.6 * R, 0.07];
  const foot: V = [0, -1.05 * R, 0.012];
  const len = Math.hypot(lnb[1] - foot[1], lnb[2] - foot[2]);
  boxAt2([0.006, len, 0.006], [0, (lnb[1] + foot[1]) / 2, (lnb[2] + foot[2]) / 2], iron, new THREE.Matrix4().makeRotationX(Math.atan2(lnb[2] - foot[2], lnb[1] - foot[1])));
  boxAt2([0.014, 0.014, 0.028], [lnb[0], lnb[1], lnb[2] - 0.004], grey);
  // The arm back to the wall and its plate on the wall.
  const back = new THREE.Vector3(...d.out).negate().transformDirection(new THREE.Matrix4().copy(m).invert());
  const armLen = 0.075;
  const am = new THREE.Matrix4().compose(back.clone().multiplyScalar(armLen / 2), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), back), new THREE.Vector3(1, 1, 1));
  out.put(new THREE.BoxGeometry(0.007, 0.007, armLen), m.clone().multiply(am), iron, [0.5, 0.3]);
  const plate = new THREE.Matrix4().compose(new THREE.Vector3(...add3(d.at, d.out, 0.002)), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...d.out)), new THREE.Vector3(1, 1, 1));
  out.put(new THREE.BoxGeometry(0.03, 0.045, 0.004), plate.multiply(new THREE.Matrix4().makeTranslation(0, 0.01, 0)), iron, [0.5, 0.3]);
}

/** A cowl on a pot: a rain cap (a collar and a conical hat over a gap) or a tall cylindrical terminal with a disc lid. */
function cowl(THREE: typeof T, out: Merge, c: CowlAt): void {
  const metal = new THREE.Color(c.kind === 0 ? 0x47494b : 0x3a3633).convertSRGBToLinear();
  const at = (g: T.BufferGeometry, y: number): void => out.put(g, new THREE.Matrix4().makeTranslation(c.at[0], c.at[1] + y, c.at[2]), metal, [0.55, 0.4], { flat: true });
  const r = c.r;
  if (c.kind === 0) {
    // The hat stands over its collar on two straps (too thin to model at any distance it is seen from: the collar's top holds it).
    at(new THREE.CylinderGeometry(r * 1.06, r * 1.06, r * 0.7, 8, 1, true), r * 0.2);
    at(new THREE.ConeGeometry(r * 1.4, r * 0.55, 8, 1, true), r * 0.85);
  } else {
    at(new THREE.CylinderGeometry(r * 0.8, r * 0.95, r * 1.8, 8, 1, true), r * 0.8);
    at(new THREE.CircleGeometry(r * 0.8, 8).rotateX(-Math.PI / 2), r * 1.7);
  }
}

/** A cloth hung on a washing line: its top along the line between u0 and u1, a little sag between its pegs, folds down it. */
function cloth(THREE: typeof T, out: Merge, line: V[], c: ClothAt): void {
  const at = (u: number): V => {
    const k = u * (line.length - 1);
    const i = Math.min(Math.floor(k), line.length - 2);
    const f = k - i;
    const a = line[i]!;
    const b = line[i + 1]!;
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
  };
  const a0 = line[0]!;
  const a1 = line[line.length - 1]!;
  const along = norm([a1[0] - a0[0], 0, a1[2] - a0[2]]);
  const nrm = cross3(along, [0, 1, 0]);
  const [nu, nv] = [6, 4];
  const p: number[] = [];
  const grid: V[][] = [];
  for (let j = 0; j <= nv; j++) {
    const row: V[] = [];
    for (let i = 0; i <= nu; i++) {
      const u = i / nu;
      const v = j / nv;
      const top = at(c.u0 + (c.u1 - c.u0) * u);
      // Pegged at its two ends: the top sags a little between them; the cloth's folds run down it, deeper toward its foot.
      const sagTop = 0.006 * Math.sin(Math.PI * u);
      const fold = 0.007 * Math.sin(u * Math.PI * 3 + c.fold * 6) * (0.3 + v);
      row.push(add3(add3(top, [0, -sagTop - c.h * v, 0]), nrm, fold));
    }
    grid.push(row);
  }
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const [a, b, cc, d] = [grid[j]![i]!, grid[j]![i + 1]!, grid[j + 1]![i + 1]!, grid[j + 1]![i]!];
      p.push(...a, ...d, ...cc, ...a, ...cc, ...b);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
  g.computeVertexNormals();
  const top = Math.max(...line.map((q) => q[1]));
  out.put(g, new THREE.Matrix4(), new THREE.Color(c.col).convertSRGBToLinear(), [0.9, 0], { shade: (q) => 0.78 + 0.22 * Math.min(1, Math.max(0, 1 - (top - q.y) / (c.h + 0.02))) });
}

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
export function makeRoofProps(THREE: typeof T, plan: RoofPlan, pics: Pictures, names: readonly [string, string] = ["Wire", "Dish"]): RoofProps {
  const rods = roofRods(plan);
  const group = new THREE.Group();
  group.name = "roofProps";
  const wires = new THREE.Mesh(rodGeometry(THREE, rods), pics.of(names[0]));
  wires.name = "Wire";
  wires.frustumCulled = false;
  wires.renderOrder = 2;
  // The ribbons widen to a pixel on screen, so they need the target's size: the target they are drawn into, at the draw.
  const res = (pics.of(names[0]).userData["u"] as { uRes: { value: T.Vector2 } }).uRes.value;
  wires.onBeforeRender = (r) => {
    const t = r.getRenderTarget();
    if (t) res.set(t.width, t.height);
    else r.getDrawingBufferSize(res);
  };
  const solid = new Merge(THREE);
  for (const d of plan.dishes) dish(THREE, solid, d);
  for (const c of plan.cowls) cowl(THREE, solid, c);
  // Each wire's end on a little iron bracket (the lane's after the rest, below).
  const iron = new THREE.Color(0x3d4040).convertSRGBToLinear();
  const brackets = (low: boolean): void => {
    for (const w of [...plan.wires, ...plan.lines].filter((x) => inLane(x.k) === low))
      for (const [p, o] of [[w.a, w.out[0]], [w.b, w.out[1]]] as [V, V][]) {
        const m = new THREE.Matrix4().compose(new THREE.Vector3(...add3(p, o, 0.003)), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...o)), new THREE.Vector3(1, 1, 1));
        solid.put(new THREE.BoxGeometry(0.01, 0.014, 0.006), m, iron, [0.5, 0.3]);
      }
  };
  brackets(false);
  // Each aerial's dipole box where the cable leaves it.
  for (const a of plan.aerials) {
    const s = a.stack;
    const big = s.i < 0 ? 1.25 : 1;
    const mx = s.mid[0] + a.corner[0] * (s.half[0] + 0.012);
    const mz = s.mid[2] + a.corner[1] * (s.half[1] + 0.012);
    const u = a.band3 ? 0.03 : 0.02 * big;
    const c: V = [mx + a.aim[0] * u, a.top - 0.035 * big - 0.006, mz + a.aim[2] * u];
    const m = new THREE.Matrix4().compose(new THREE.Vector3(...c), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), new THREE.Vector3(...a.aim)), new THREE.Vector3(1, 1, 1));
    solid.put(new THREE.BoxGeometry(0.014 * big, 0.012 * big, 0.018 * big), m, new THREE.Color(0x2c2e30).convertSRGBToLinear(), [0.5, 0]);
  }
  // From here on, the lane's: its wires' brackets, the telephone box on 125 under X1, and the washing (the same two-sided shell as the
  // dishes, so it rides in their mesh: one draw for every solid above the street).
  const solidLow = solid.pos.length / 3;
  brackets(true);
  const x1 = plan.wires.find((w) => w.k === "X1");
  if (x1) {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(...add3(add3(x1.b, x1.out[1], 0.008), [0, -0.23, 0])), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...x1.out[1])), new THREE.Vector3(1, 1, 1));
    solid.put(new THREE.BoxGeometry(0.03, 0.04, 0.016), m, new THREE.Color(0x8d8c86).convertSRGBToLinear(), [0.6, 0]);
  }
  plan.cloths.forEach((c) => {
    const l = plan.lines[c.line]!;
    cloth(THREE, solid, sagging(add3(l.a, l.out[0], 0.012), add3(l.b, l.out[1], 0.012), l.sag), c);
  });
  const solids = new THREE.Mesh(solid.geometry(), pics.of(names[1]));
  solids.name = "Dish";
  solids.castShadow = false;
  solids.receiveShadow = true;
  wires.castShadow = wires.receiveShadow = false;
  group.add(solids, wires);
  const wireLow = rods.filter((r) => !r.low).reduce((n, r) => n + 6 * (r.pts.length - 1), 0);
  return {
    group,
    meshes: { wires, solids },
    plan,
    rods,
    laneOnly(on) {
      wires.geometry.setDrawRange(on ? wireLow : 0, Infinity);
      solids.geometry.setDrawRange(on ? solidLow : 0, Infinity);
    },
  };
}
