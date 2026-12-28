// One water from the lane to the sea. The lane's gutter, the culvert, the brook and the sea's edge are one water: one
// level along the route, one shader (coded.ts `water`) with one colour, depth, flow and reflection rule. This file holds what the two
// places (the town draws the lane and the pipe, the coast the brook) must agree on: the water's level along the route, the pipe's
// middle line, and the boat's place on the water. Every number is by eye. No three.js here: the tables are plain numbers, so the
// shaders and the meshes read the same ones.
import { ease } from "./paper.js";
import { REAL_DRAUGHT } from "./realpaper.js";
import { AT_SEA, END_Z, LANE_X, OUTLET, PIPE, PIPE_R, SEA_Y, WATER_Y, lateLetter, type V } from "./route.js";

/** How far the boat's keel sits under the water (it rides low, wet through). The water's level in the pipe is the keel's path plus this. */
export const SINK = 0.03;
/** Where the water's level leaves the lane's WATER_Y (the culvert's mouth) and where it has come down to SEA_Y (past the outlet). */
export const LEVEL_Z: readonly [number, number] = [END_Z + 0.1, OUTLET[2] - 1.6];
const STEP = 0.05;

/** The letter's height along z from 21 to 25.6 s, without its bob: the boat's keel path. Sorted by z, near to far. */
const keelPath: [number, number][] = (() => {
  const out: [number, number][] = [];
  for (let t = 21; t <= 25.6; t += 0.004) {
    const p = lateLetter(t).p;
    out.push([p[2], p[1] - 0.012 * Math.sin(t * 3.1)]);
  }
  return out.sort((a, b) => b[0] - a[0]);
})();
function keelAt(z: number): number {
  const n = keelPath.length;
  if (z >= keelPath[0]![0]) return keelPath[0]![1];
  for (let i = 1; i < n; i++) {
    const [z1, y1] = keelPath[i]!;
    if (z >= z1) {
      const [z0, y0] = keelPath[i - 1]!;
      return z0 === z1 ? y1 : y0 + ((z - z0) / (z1 - z0)) * (y1 - y0);
    }
  }
  return keelPath[n - 1]![1];
}

const smooth = (a: number, b: number, x: number): number => {
  const u = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return u * u * (3 - 2 * u);
};

/** The water's level on the route's middle line at z: the lane's WATER_Y, down the pipe with the boat's keel (so it rides in it), and
 * out of the outlet down to SEA_Y. Never above WATER_Y, so the lane's water does not step at the mouth. */
export function waterLevel(z: number): number {
  if (z >= LEVEL_Z[0]) return WATER_Y;
  const inPipe = Math.min(WATER_Y, keelAt(z) + SINK);
  if (z >= OUTLET[2]) return inPipe;
  // Out of the outlet it falls with the boat, then lies at the sea's level.
  return SEA_Y + (inPipe - SEA_Y) * (1 - smooth(OUTLET[2], LEVEL_Z[1], z));
}

// ---- the pipe's middle line (three.js's centripetal Catmull-Rom through PIPE, as street.ts lays the tube) ----
function catmull(points: readonly V[], u: number): V {
  const n = points.length;
  const p = (n - 1) * u;
  let i = Math.floor(p);
  let w = p - i;
  if (i >= n - 1) {
    i = n - 2;
    w = 1;
  }
  const p1 = points[i]!;
  const p2 = points[i + 1]!;
  const p0 = i > 0 ? points[i - 1]! : (p1.map((v, k) => 2 * v - p2[k]!) as V);
  const p3 = i + 2 < n ? points[i + 2]! : (p2.map((v, k) => 2 * v - p1[k]!) as V);
  const d2 = (a: V, b: V): number => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
  let dt0 = Math.pow(d2(p0, p1), 0.25);
  let dt1 = Math.pow(d2(p1, p2), 0.25);
  let dt2 = Math.pow(d2(p2, p3), 0.25);
  if (dt1 < 1e-4) dt1 = 1;
  if (dt0 < 1e-4) dt0 = dt1;
  if (dt2 < 1e-4) dt2 = dt1;
  return [0, 1, 2].map((k) => {
    const [x0, x1, x2, x3] = [p0[k]!, p1[k]!, p2[k]!, p3[k]!];
    const t1 = ((x1 - x0) / dt0 - (x2 - x0) / (dt0 + dt1) + (x2 - x1) / dt1) * dt1;
    const t2 = ((x2 - x1) / dt1 - (x3 - x1) / (dt1 + dt2) + (x3 - x2) / dt2) * dt1;
    const c2 = -3 * x1 + 3 * x2 - 2 * t1 - t2;
    const c3 = 2 * x1 - 2 * x2 + t1 + t2;
    return x1 + t1 * w + c2 * w * w + c3 * w * w * w;
  }) as V;
}
const middle: [number, number][] = (() => {
  const out: [number, number][] = [];
  for (let i = 0; i <= 2000; i++) {
    const q = catmull(PIPE, i / 2000);
    out.push([q[2], q[1]]);
  }
  return out;
})();
/** The height of the pipe's middle line at z (between its mouth and its outlet). */
export function pipeMiddle(z: number): number {
  if (z >= middle[0]![0]) return middle[0]![1];
  for (let i = 1; i < middle.length; i++) {
    const [z1, y1] = middle[i]!;
    if (z >= z1) {
      const [z0, y0] = middle[i - 1]!;
      return y0 + ((z - z0) / (z1 - z0)) * (y1 - y0);
    }
  }
  return middle[middle.length - 1]![1];
}
/** The water's half width at z inside the pipe: the chord of the tube's section at the water's level. */
export function pipeChord(z: number): number {
  const dy = waterLevel(z) - pipeMiddle(z);
  return Math.sqrt(Math.max(PIPE_R * PIPE_R - dy * dy, 0));
}

// ---- the tables the shaders read ----
const fx = (v: number): string => v.toFixed(5);
/** A GLSL function `name(z)` that reads `fn` from a table every STEP from z0 down to z1 (linear between, held past the ends). */
function table(name: string, fn: (z: number) => number, z0: number, z1: number): string {
  const n = Math.round((z0 - z1) / STEP) + 1;
  const vals = Array.from({ length: n }, (_, i) => fx(fn(z0 - i * STEP)));
  return `const float ${name}T[${n}]=float[${n}](${vals.join(",")});
float ${name}(float z){float u=clamp((${fx(z0)}-z)/${fx(STEP)},0.,${fx(n - 1.001)});int i=int(u);return mix(${name}T[i],${name}T[i+1],u-float(i));}`;
}
/** aqLevel(z): the water's level; aqMid(z): the pipe's middle line. The pipe's wall and the water both read them. */
export const LEVEL_GLSL = table("aqLevel", waterLevel, END_Z + 0.5, LEVEL_Z[1] - 0.2) + "\n" + table("aqMid", pipeMiddle, END_Z + 0.1, OUTLET[2]);

// ---- the boat on the water ----
/** Where the letter touches the water at road time t: x, keel height, z, its heading (yaw), its pitch, how far it is a boat (0 the flat
 * sheet, 1 the boat), and how far it is on the water at all (0 in the air or on the doorstep). */
export type OnWater = { x: number; y: number; z: number; yaw: number; pitch: number; boat: number; on: number };
export function boatOnWater(t: number, real = false): OnWater {
  const l = lateLetter(t, real);
  const on = ease(t, 17.65, 18.05) * (1 - ease(t, 30.4, 30.7));
  const boat = l.fold.form === "boat" ? l.fold.k : 0;
  return { x: l.p[0], y: l.p[1], z: l.p[2], yaw: l.r[1], pitch: l.r[0], boat, on };
}

/** The lane's water and the pipe's as one strip: the gutter's width in the lane, the chord of the pipe inside it, its level from
 * waterLevel. [x, y, z] rows across, near to far; `across` points a row, `rows` rows. */
export function townWaterStrip(gutter: readonly [number, number], nearZ: number): { pos: Float32Array; across: number; rows: number } {
  const across = 13;
  const zs: number[] = [];
  for (let z = nearZ; z > END_Z + 1; z -= 0.06) zs.push(z);
  for (let z = END_Z + 1; z > OUTLET[2]; z -= 0.03) zs.push(z);
  zs.push(OUTLET[2]);
  const pos = new Float32Array(zs.length * across * 3);
  zs.forEach((z, j) => {
    // In the lane the gutter's width; in the pipe its chord, a little past the wall (the tube, drawn from inside, hides the rest).
    const inPipe = z < END_Z;
    const half = inPipe ? pipeChord(z) + 0.03 : (gutter[1] - gutter[0]) / 2;
    const mid = (gutter[0] + gutter[1]) / 2;
    for (let i = 0; i < across; i++) {
      const k = (j * across + i) * 3;
      pos[k] = mid + (i / (across - 1) - 0.5) * 2 * half;
      pos[k + 1] = waterLevel(z);
      pos[k + 2] = z;
    }
  });
  return { pos, across, rows: zs.length };
}

/** The brook's water: from the outlet past the sea's edge (z -74, where the sea's own grid starts), 5.4 wide. Its level is SEA_Y but
 * for the tongue of water out of the pipe (brookLift). It lies flat as far as the boat is at 30 s (z -71.3), then takes on the sea's
 * swell (`sea`: none at sea[0], all of it at sea[1]); with all of it, it runs out over the sea and fades (`fade`: opaque at fade[0],
 * gone at fade[1]), so where it fades the sea under it has the same swell and no seam shows. With the swell it stands `over` above
 * the sea (coded.ts aqOver), whose coarser grid would otherwise poke through it. The swell must not begin at z -62,
 * over the flat brook's bed: a piece of the sea laid there under it would show its crests through the flat water (the 28 s wedge). */
export const BROOK = { x0: LANE_X - 2.7, x1: LANE_X + 2.7, z0: OUTLET[2], z1: -77.2, sea: [-71.5, -74] as const, fade: [-74.2, -77] as const, over: 0.04 } as const;
/** How much of the sea's swell the brook carries at z (0 to 1): the shader's aqSwellW. */
export function brookSwell(z: number): number {
  return 1 - smooth(BROOK.sea[1], BROOK.sea[0], z);
}
/** How far the boat rides the sea's swell at road time t, at z: as much as the water under it carries (brookSwell), and all of it once
 * it is out at sea (AT_SEA), until it comes ashore. The letter (take.ts onSwell) and the water's rise round it (aimWater) share it. */
export function boatSwell(t: number, z: number): number {
  return Math.max(brookSwell(z), ease(t, AT_SEA[0], AT_SEA[0] + 0.6)) * (1 - ease(t, AT_SEA[1] - 0.5, AT_SEA[1]));
}
/** How far the water out of the outlet stands over SEA_Y at (x, z): it falls with the boat and fans out. */
export function brookLift(x: number, z: number): number {
  const c = waterLevel(z) - SEA_Y;
  const w = 0.42 + 0.9 * smooth(OUTLET[2], OUTLET[2] - 2.5, z);
  const d = (x - LANE_X) / w;
  return c * Math.exp(-d * d);
}
export function brookStrip(): { pos: Float32Array; across: number; rows: number } {
  const across = 37;
  const zs: number[] = [];
  for (let z = BROOK.z0; z > BROOK.z0 - 4; z -= 0.05) zs.push(z);
  for (let z = BROOK.z0 - 4; z > BROOK.z1; z -= 0.25) zs.push(z);
  zs.push(BROOK.z1);
  const pos = new Float32Array(zs.length * across * 3);
  zs.forEach((z, j) => {
    for (let i = 0; i < across; i++) {
      const k = (j * across + i) * 3;
      const x = BROOK.x0 + (i / (across - 1)) * (BROOK.x1 - BROOK.x0);
      pos[k] = x;
      pos[k + 1] = SEA_Y + brookLift(x, z);
      pos[k + 2] = z;
    }
  });
  return { pos, across, rows: zs.length };
}

/** The letter's half width and half length on the water in the take: [flat x, flat z, boat x, boat z] (coded.ts aqFrame). */
export const BOAT_FOOT: readonly [number, number, number, number] = [0.26, 0.33, 0.075, 0.34];
/** The same for the real letter at full size (`?look=real`): its boat is narrow and short at the waterline (realpaper.ts REAL_BOAT). */
export const REAL_FOOT: readonly [number, number, number, number] = [0.25, 0.32, 0.062, 0.2];
/**
 * `?look=real`: the letter on the water. The take lifts the water to the letter (aqHump); a letter a third of the size cannot carry that,
 * so here the letter comes down to the water: its keel `draught` under the water's own level when it is a boat, a hair over it when it lies flat. Gives the keel's height, the water's rest
 * level there (no swell: the coast adds it to both) and how far it is afloat (0 in the air or on the doorstep). `k`: the letter's
 * size (take.ts realScale); (x, y, z): where the take has it at road time t.
 */
export function realAfloat(t: number, x: number, y: number, z: number, k: number): { y: number; level: number; on: number; draught: number } {
  const on = ease(t, 17.55, 17.9) * (1 - ease(t, 35.0, 35.75));
  const level = z >= OUTLET[2] ? waterLevel(z) : SEA_Y + brookLift(x, z);
  const l = lateLetter(t, true).fold;
  // In the pipe the camera looks down into the hull: it rides higher, so no water stands in it.
  const deep = 1 - 0.85 * ease(t, 20.8, 21.6) * (1 - ease(t, 24.9, 25));
  const draught = REAL_DRAUGHT * 0.5 * deep * k * (l.form === "boat" ? ease(l.k, 0.2, 1) : 0);
  const bob = 0.012 * k * Math.sin(t * 3.1);
  return { y: y + (level - draught + 0.003 * k + bob * 0.3 - y) * on, level, on, draught };
}
/** The real letter's footprint into a water surface's uniforms (coded.ts uBoatF, uBoatS), at size k. */
export function aimReal(u: { uBoatF: { value: Vec4Like }; uBoatS: { value: { set(x: number, y: number, z: number): unknown } } }, k: number): void {
  u.uBoatF.value.set(REAL_FOOT[0] * k, REAL_FOOT[1] * k, REAL_FOOT[2] * k, REAL_FOOT[3] * k);
  u.uBoatS.value.set(k, 0, 0.03);
}

type Vec4Like = { set(x: number, y: number, z: number, w: number): unknown };
/** The letter into a water surface's uniforms (coded.ts aqHump, aqWake) at road time t: uBoat x, keel y, z, on the water; uBoatR its
 * heading, pitch, how far it is a boat, and its speed over the water (units a second). `lift`: how far the swell lifts it now (the
 * coast: seaHeight times boatSwell), so the water's rise round it follows it up and down. */
export function aimWater(u: { uBoat: { value: Vec4Like }; uBoatR: { value: Vec4Like } }, t: number, lift = 0, real = false): void {
  const b = boatOnWater(t, real);
  const a = lateLetter(t - 0.05).p;
  const c = lateLetter(t + 0.05).p;
  u.uBoat.value.set(b.x, b.y + lift, b.z, b.on);
  u.uBoatR.value.set(b.yaw, b.pitch, b.boat, Math.hypot(c[0] - a[0], c[2] - a[2]) / 0.1);
}

/** Two triangles a cell for a grid of `rows` rows of `across` points, row after row, facing up when rows run toward -z and points toward +x. */
export function gridIndex(across: number, rows: number): number[] {
  const idx: number[] = [];
  for (let j = 0; j < rows - 1; j++)
    for (let i = 0; i < across - 1; i++) {
      const a = j * across + i;
      const b = a + across;
      idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
  return idx;
}
