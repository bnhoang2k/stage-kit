// `?look=real` only: the old town's plan. Streets came first here: they wind up both banks from the lane and the market place, and houses
// were built along them wall to wall, each turned to its street. So the plan is a list of streets, the few great buildings, the open
// places, then plots walked down both sides of every street, the lamps along them and trees where nothing was built. Local frame of a
// plot: z along its street, x across it; turned about y by `turn`. A pure function of constants and a hash. Every number is by eye.
import { hillAt, pick } from "./oldtown.js";

type P2 = readonly [number, number];
/** A turned box on the ground: its middle, half extents across and along, and its turn about y. */
export type Box2 = { x: number; z: number; hx: number; hz: number; turn: number };
export type Plot = Box2 & {
  /** Which way its street lies along its own x, its street and its run (houses built as one terrace share one). */
  front: 1 | -1;
  street: number;
  run: number;
  /** Built as one terrace: the run's houses are alike. */
  terrace: boolean;
  /** A low building behind the street's houses: a workshop, a stable, a cottage in a yard. */
  low: boolean;
  /** The plot joined to its z0 end and to its z1 end (indices), or -1. */
  joins: [number, number];
};
export type Landmark = Box2 & { kind: "church" | "mill" | "flue" | "hall" | "tower" | "school" | "flue2" };
export type Tree = { x: number; z: number; h: number; seed: number };
export type TownPlan = { plots: Plot[]; landmarks: readonly Landmark[]; lamps: [number, number][]; trees: Tree[]; streets: { pts: P2[]; half: number }[] };

/** The streets: half width, then the points of their middle lines. */
const STREETS: readonly (readonly [number, readonly P2[]])[] = [
  // The lane's own street, on toward the first room.
  [0.75, [[-3.0, -3.5], [-3.2, -9], [-2.95, -14.5]]],
  // The left bank: the street behind the lane, the climbing streets off it, the two that keep to one height.
  [0.42, [[-9.3, -3], [-8.7, -9], [-9.4, -16], [-8.7, -23], [-9.4, -30], [-8.3, -36.5], [-5.6, -41.5], [-4.2, -43.5]]],
  [0.34, [[-9, -12], [-12.5, -15.5], [-15.8, -15], [-19, -17.5], [-23, -17], [-30, -21]]],
  [0.34, [[-9.1, -20], [-12, -22.6], [-15.4, -22.4], [-19.5, -26], [-25, -26.4], [-31, -30]]],
  [0.36, [[-9.2, -28.5], [-12.4, -31.4], [-16, -31.6], [-19, -34.6], [-24.5, -35.4], [-31, -39]]],
  [0.34, [[-7.4, -38.4], [-10.6, -37.2], [-14.4, -38.6], [-18, -41.6], [-23.5, -42], [-31, -46]]],
  [0.36, [[-5.6, -45.2], [-9.4, -45.6], [-13.2, -47.4], [-17.5, -49.4], [-23, -49.6], [-31, -54]]],
  [0.32, [[-15.6, -4], [-15, -11], [-15.9, -19], [-15.2, -27], [-16.4, -35], [-15.2, -43], [-16.6, -51], [-14.4, -60], [-15.6, -72]]],
  [0.32, [[-23.5, -5], [-22.4, -20], [-23.8, -33], [-22.4, -48], [-24, -62], [-22, -78]]],
  // Behind the church.
  [0.4, [[-5.4, -46.5], [-6.4, -52], [-5.2, -58], [-6.6, -65], [-5.2, -73], [-6.5, -86]]],
  [0.34, [[-5.6, -55.4], [-9.5, -56], [-14, -58.4], [-19, -58.4], [-24, -61], [-31, -66]]],
  [0.34, [[-31, -75], [-22, -71.6], [-14, -70.4], [-6, -71.6], [2, -69.4], [10, -71.4], [19, -69.6], [31, -73]]],
  [0.34, [[-31, -84], [-15, -80], [0, -80.4], [14, -82], [31, -79]]],
  // The right bank, the same way.
  [0.36, [[1.4, -3.5], [1.8, -10], [1.2, -16], [2.0, -21.6]]],
  [0.42, [[5.6, -3], [5.1, -10], [5.7, -17], [4.7, -24], [5.3, -30.5], [3.6, -36.5], [0.6, -41.6], [-1.2, -43.8]]],
  [0.34, [[5.2, -8], [8.6, -9.6], [12, -8.6], [16, -11.4], [21, -11], [31, -15]]],
  [0.34, [[5.5, -15.6], [9, -17.4], [12.6, -16.6], [16.4, -19.6], [21, -19.4], [31, -23]]],
  [0.34, [[4.9, -23], [8.4, -25], [12, -24.4], [16, -27.6], [21, -27.4], [31, -31]]],
  [0.36, [[5.2, -31], [8.4, -32.4], [12, -31.8], [16, -35], [21, -35], [31, -39]]],
  [0.36, [[2.4, -38.8], [5.6, -40.2], [9.4, -39.4], [13.6, -42.6], [18.6, -42.6], [31, -47]]],
  [0.32, [[11.4, -4], [11.9, -13], [11, -21], [12, -29], [11.2, -36], [12.6, -45], [11.4, -54], [12.8, -63], [11.6, -76]]],
  [0.32, [[20.5, -5], [19.6, -19], [21, -33], [19.8, -47], [21, -62], [19.6, -77]]],
  [0.36, [[-0.6, -45.4], [2.4, -49.6], [3.4, -55], [2.2, -61], [3.6, -68], [2.4, -80]]],
  [0.34, [[2.8, -51.8], [6.6, -52.6], [10.4, -51.4], [15, -54], [20.6, -53.6], [31, -57]]],
  [0.34, [[2.6, -59.6], [6.6, -60.6], [11.6, -59.6], [16, -62.4], [22, -62], [31, -65]]],
];

/** The great buildings, set down before any house. */
export const LANDMARKS: readonly Landmark[] = [
  // The parish church stands at the end of the market place, on the lane's own line, so the lane leads the eye to its spire.
  { kind: "church", x: -2.6, z: -49.6, hx: 1.65, hz: 2.75, turn: 0.62 },
  { kind: "mill", x: 7.1, z: -46.2, hx: 1.25, hz: 2.9, turn: 1.25 },
  { kind: "flue", x: 9.7, z: -43.6, hx: 0.42, hz: 0.42, turn: 0 },
  { kind: "hall", x: -10.4, z: -41.6, hx: 1.35, hz: 2.7, turn: 1.32 },
  { kind: "tower", x: -18.9, z: -53.4, hx: 1.3, hz: 2.2, turn: 1.1 },
  { kind: "school", x: -12.6, z: -27.1, hx: 1.05, hz: 2.0, turn: 1.45 },
  { kind: "flue2", x: -13.2, z: -19.2, hx: 0.34, hz: 0.34, turn: 0 },
  { kind: "school", x: 15.8, z: -47.6, hx: 1.1, hz: 2.3, turn: 1.9 },
];
/** Open ground no plot may take: [x0, x1, z0, z1]. The lane's kept houses and closes, the landing house's yard, the pipe's run, the market. */
const KEEP: readonly (readonly [number, number, number, number])[] = [
  [-7.7, -4.3, -38, -13],
  [-4.4, -1.4, -44, -14.6],
  [-2.4, 0.35, -24.6, -13],
  [-2.4, 3.6, -30.3, -22.8],
  [-2.4, 0.9, -38.3, -30],
  [-5.6, 0.4, -46.6, -41.6],
];

const rot = (b: Box2, u: number, v: number): [number, number] => {
  const [c, s] = [Math.cos(b.turn), Math.sin(b.turn)];
  return [b.x + u * c + v * s, b.z - u * s + v * c];
};
/** A point in a box's own frame: across it and along it. */
export function inBox(b: Box2, x: number, z: number): [number, number] {
  const [c, s] = [Math.cos(b.turn), Math.sin(b.turn)];
  const [dx, dz] = [x - b.x, z - b.z];
  return [dx * c - dz * s, dx * s + dz * c];
}
/** How far a point stands outside a box (negative inside it). */
export function clearOf(b: Box2, x: number, z: number): number {
  const [u, v] = inBox(b, x, z);
  return Math.max(Math.abs(u) - b.hx, Math.abs(v) - b.hz);
}
const corners = (b: Box2): [number, number][] => [rot(b, b.hx, b.hz), rot(b, -b.hx, b.hz), rot(b, -b.hx, -b.hz), rot(b, b.hx, -b.hz)];
/** Whether two boxes overlap by more than `slack`. */
function overlap(a: Box2, b: Box2, slack: number): boolean {
  if (Math.hypot(a.x - b.x, a.z - b.z) > Math.hypot(a.hx, a.hz) + Math.hypot(b.hx, b.hz)) return false;
  for (const [p, q] of [[a, b], [b, a]] as const) {
    const cs = corners(q).map(([x, z]) => inBox(p, x, z));
    for (const k of [0, 1] as const) {
      const h = (k ? p.hz : p.hx) - slack;
      if (cs.every((c) => c[k] > h) || cs.every((c) => c[k] < -h)) return false;
    }
  }
  return true;
}
const rect = ([x0, x1, z0, z1]: readonly [number, number, number, number]): Box2 => ({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, hx: (x1 - x0) / 2, hz: (z1 - z0) / 2, turn: 0 });

/** A smooth line through points, a step every 0.1. */
function line(pts: readonly P2[]): P2[] {
  const out: P2[] = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    const [a, b, c, d] = [pts[Math.max(i - 1, 0)]!, pts[i]!, pts[i + 1]!, pts[Math.min(i + 2, pts.length - 1)]!];
    const n = Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / 0.1);
    for (let k = 0; k < n; k++) {
      const t = k / n;
      const f = (q: 0 | 1): number => 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t * t * t);
      out.push([f(0), f(1)]);
    }
  }
  return out;
}

let kept: TownPlan | null = null;
/** The plan, worked out once. */
export function townPlan(): TownPlan {
  if (kept) return kept;
  const streets = STREETS.map(([half, pts]) => ({ half, pts: line(pts) }));
  const keep = KEEP.map(rect);
  const plots: Plot[] = [];
  const gardens: P2[] = [];
  // Every third point is enough: 0.3 apart, under any street's half width.
  const thin = streets.map((s) => s.pts.filter((_, i) => i % 3 === 0));
  const inStreet = (box: Box2, own: number, more = 0): boolean => {
    const reach = Math.hypot(box.hx, box.hz) + 0.9;
    return thin.some((q, i) => {
      const w = streets[i]!.half * (i === own ? 0.8 : 1) + more;
      return q.some(([x, z]) => Math.abs(x - box.x) < reach && Math.abs(z - box.z) < reach && clearOf(box, x, z) < w);
    });
  };
  let run = 0;
  let seed = 0;
  streets.forEach((s, si) => {
    for (const side of [1, -1] as const) {
      const n = s.pts.length;
      let at = Math.floor(6 * pick(si, 11, side));
      let last = -1;
      let left = 0;
      let terrace = false;
      let size: [number, number] = [1, 1.4];
      while (at < n - 6) {
        const id = seed++;
        const r = (q: number): number => pick(id, 700 + q);
        if (left <= 0) {
          run++;
          terrace = r(0) < 0.42;
          left = terrace ? 3 + Math.floor(r(1) * 5) : 1 + Math.floor(r(1) * 3);
          // The rows are narrow and all one size; what stands alone was built to its owner's purse.
          size = terrace ? [0.78 + 0.3 * r(2), 1.15 + 0.35 * r(3)] : [1.0 + 0.9 * r(2), 1.2 + 0.6 * r(3)];
          // A passage or a yard between two builds, now and then.
          if (r(4) < 0.3) {
            at += 2 + Math.floor(8 * r(5));
            last = -1;
          }
        }
        const grand = !terrace && r(6) < 0.12;
        const l = terrace ? size[0] : grand ? 2.0 + 0.9 * r(7) : size[0] * (0.75 + 0.5 * r(7));
        const w = terrace ? size[1] : grand ? 1.6 + 0.3 * r(8) : size[1] * (0.85 + 0.3 * r(8));
        const mid = at + Math.round(l * 5);
        if (mid >= n - 2) break;
        const [a, b] = [s.pts[Math.max(mid - 5, 0)]!, s.pts[Math.min(mid + 5, n - 1)]!];
        const turn = Math.atan2(b[0] - a[0], b[1] - a[1]);
        const off = s.half + 0.1 + (terrace ? 0.004 * (left % 2) : 0.14 * r(9) ** 2) + w / 2;
        const p = s.pts[mid]!;
        const box: Box2 = { x: p[0] + side * off * Math.cos(turn), z: p[1] - side * off * Math.sin(turn), hx: w / 2, hz: l / 2 + 0.02, turn };
        const bad =
          box.z > -4.4 ||
          keep.some((k) => overlap(k, box, 0)) ||
          LANDMARKS.some((k) => overlap({ ...k, hx: k.hx + 0.25, hz: k.hz + 0.25 }, box, 0)) ||
          plots.some((k, i) => overlap(k, box, i === last ? 0.16 : 0.03)) ||
          inStreet(box, si);
        if (bad) {
          at += 3;
          last = -1;
          left--;
          continue;
        }
        // Some ground was never built on: a garden to the street with old trees in it.
        if (!terrace && r(10) < 0.13 && Math.abs(box.x) > 5) {
          gardens.push([box.x, box.z]);
          at += Math.round(l * 13);
          last = -1;
          left--;
          continue;
        }
        const joined = last >= 0 && Math.abs(plots[last]!.turn - turn) < 0.16;
        plots.push({ ...box, front: side > 0 ? -1 : 1, street: si, run, terrace, low: false, joins: [joined ? last : -1, -1] });
        if (joined) plots[last]!.joins[1] = plots.length - 1;
        last = plots.length - 1;
        at += Math.round(l * 10);
        left--;
      }
    }
  });
  // Behind them the yards filled up with low buildings, square to whichever houses stand nearest.
  const front = plots.length;
  for (let i = 0; i < 1500 && plots.length < front + 210; i++) {
    const [x, z] = [-29 + 58 * pick(i, 71), -6 - 74 * pick(i, 72)];
    let near = plots[0]!;
    let d = 99;
    for (let k = 0; k < front; k++) {
      const e = Math.hypot(plots[k]!.x - x, plots[k]!.z - z);
      if (e < d) [near, d] = [plots[k]!, e];
    }
    const box: Box2 = { x, z, hx: 0.26 + 0.14 * pick(i, 73), hz: 0.3 + 0.35 * pick(i, 74), turn: near.turn + (pick(i, 75) < 0.4 ? Math.PI / 2 : 0) };
    const wide = { ...box, hx: box.hx + 0.14, hz: box.hz + 0.14 };
    if (keep.some((k) => overlap(k, wide, 0)) || LANDMARKS.some((k) => overlap(k, wide, 0)) || plots.some((k) => overlap(k, wide, 0)) || inStreet(box, -1, 0.1)) continue;
    plots.push({ ...box, front: 1, street: -1, run: ++run, terrace: false, low: true, joins: [-1, -1] });
  }
  const solid: Box2[] = [...plots, ...LANDMARKS];
  // A lamp every dozen metres or so, first on one side of the street and then on the other, at the house fronts.
  const lamps: [number, number][] = [];
  streets.forEach((s, si) => {
    for (let k = 8 + (si % 5) * 3, q = 0; k < s.pts.length - 4; k += 22 + Math.floor(9 * pick(si, 40, q)), q++) {
      const [a, b] = [s.pts[k - 3]!, s.pts[k + 3]!];
      const turn = Math.atan2(b[0] - a[0], b[1] - a[1]);
      const e = (q % 2 ? 1 : -1) * (s.half - 0.02);
      const [x, z] = [s.pts[k]![0] + e * Math.cos(turn), s.pts[k]![1] - e * Math.sin(turn)];
      if (Math.abs(x) > 13 || z > -5 || z < -61 || solid.some((o) => clearOf(o, x, z) < 0.07) || keep.slice(0, 5).some((o) => clearOf(o, x, z) < 0.1)) continue;
      if (lamps.every(([c, d]) => Math.hypot(c - x, d - z) > 1.5)) lamps.push([x, z]);
    }
  });
  for (const p of [[-4.6, -42.6], [-1.3, -42.3], [-4.9, -45.3], [-0.9, -46.2]] as const) if (solid.every((o) => clearOf(o, p[0], p[1]) > 0.1)) lamps.push([p[0], p[1]]);
  // Trees where nothing was built: the market place's, the churchyard's, then the gardens behind the houses.
  const trees: Tree[] = [];
  const room = (x: number, z: number, d: number, apart: number): boolean =>
    solid.every((o) => clearOf(o, x, z) > d) && !inStreet({ x, z, hx: 0, hz: 0, turn: 0 }, -1, 0.16) && trees.every((t) => Math.hypot(t.x - x, t.z - z) > apart * (t.h + 0.6) * 0.5);
  for (const [x, z, h] of [[-3.9, -38.2, 1.9], [-1.9, -39.6, 1.7], [-3.8, -40.6, 2.1], [-2.0, -41.8, 1.8], [-5.0, -47.6, 2.4], [-0.4, -47.7, 2.2], [0.3, -50.8, 2.6], [-4.9, -52.4, 2.5], [-1.6, -53.2, 2.3]] as const) if (room(x, z, 0.12, 0.4)) trees.push({ x, z, h, seed: pick(Math.round(x * 90), 60) });
  gardens.forEach(([x, z], i) => {
    for (const [dx, dz, h] of [[0, 0, 2.5 + 0.9 * pick(i, 57)], [0.7, 0.4, 1.7], [-0.6, -0.5, 1.9]] as const) if (room(x + dx, z + dz, 0.16, 0.3)) trees.push({ x: x + dx, z: z + dz, h, seed: pick(i, 58 + dx) });
  });
  for (let i = 0; i < 4200 && trees.length < 270; i++) {
    const [x, z] = [-30 + 60 * pick(i, 51), -6 - 78 * pick(i, 52)];
    if (keep.some((k) => clearOf(k, x, z) < 0.3)) continue;
    const h = 1.2 + 1.7 * pick(i, 53) ** 1.4;
    if (hillAt(x, z) < 0.3 && x > -7 && x < 4 && z > -37) continue;
    if (room(x, z, 0.1 + 0.09 * h, 0.75)) trees.push({ x, z, h, seed: pick(i, 54) });
  }
  kept = { plots, landmarks: LANDMARKS, lamps, trees, streets };
  return kept;
}

/** The ground's picture from above, for its shader (oldtown-look.ts): red how near the nearest wall's foot is, green how much it is paved. */
export const GROUND_MAP = { x0: -32, x1: 32, z0: -90, z1: 6, w: 640, h: 960 } as const;
export function groundMap(fixed: readonly Box2[]): Uint8Array<ArrayBuffer> {
  const { x0, x1, z0, z1, w, h } = GROUND_MAP;
  const plan = townPlan();
  const out = new Uint8Array(w * h * 4);
  const X = (x: number): number => Math.round(((x - x0) / (x1 - x0)) * w - 0.5);
  const Z = (z: number): number => Math.round(((z - z0) / (z1 - z0)) * h - 0.5);
  const each = (x: number, z: number, r: number, f: (i: number, x: number, z: number) => void): void => {
    for (let j = Math.max(Z(z - r), 0); j <= Math.min(Z(z + r), h - 1); j++) for (let i = Math.max(X(x - r), 0); i <= Math.min(X(x + r), w - 1); i++) f((j * w + i) * 4, x0 + ((i + 0.5) / w) * (x1 - x0), z0 + ((j + 0.5) / h) * (z1 - z0));
  };
  const up = (i: number, v: number): void => void (out[i] = Math.max(out[i]!, Math.round(255 * Math.min(Math.max(v, 0), 1))));
  for (const b of [...fixed, ...plan.plots, ...plan.landmarks])
    each(b.x, b.z, Math.hypot(b.hx, b.hz) + 0.6, (i, x, z) => {
      const d = clearOf(b, x, z);
      up(i, Math.exp(-Math.max(d, 0) / 0.16));
      up(i + 1, (0.2 - d) / 0.12);
    });
  for (const s of plan.streets) s.pts.forEach(([a, b], k) => (k % 2 ? undefined : each(a, b, s.half + 0.4, (i, x, z) => up(i + 1, (s.half + 0.2 - Math.hypot(x - a, z - b)) / 0.12))));
  for (const k of KEEP) {
    const b = rect(k);
    each(b.x, b.z, Math.hypot(b.hx, b.hz) + 0.3, (i, x, z) => up(i + 1, (0.1 - clearOf(b, x, z)) / 0.2));
  }
  return out;
}
