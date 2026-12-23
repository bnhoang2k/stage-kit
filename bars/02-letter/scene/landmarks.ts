// `?look=real` only: the old town's great buildings (a church with its spire, a second tower, a mill and its chimney, a long hall, schools)
// and its trees, built from the same walls, openings and roofs as its houses (oldtown.ts). They are what the eye rests on over the roofs.
// Each is built square about its middle, then turned (townplan.ts LANDMARKS). Every number is by eye; 1 unit is about 4.7 m.
import { STREET_LEVEL } from "./houses.js";
import { LEAD, PANE, PART, WALLS, WINDOWS, boss, faceOf, hillAt, house, landingUnit, lin, mix, on, pick, roofOf, slope, tube, unit, wallFace, wind, type Hole, type Out, type Unit } from "./oldtown.js";
import type { Landmark, Tree } from "./townplan.js";

type V = [number, number, number];
type C3 = readonly [number, number, number];

/** A building's own unit: the parts of a house that its walls and roof read. */
function base(l: Landmark, id: number, over: Partial<Unit>): Unit {
  const ground = STREET_LEVEL - 0.08 + hillAt(l.x, l.z);
  return { ...landingUnit(), i: 9000 + id, k: 0, x0: l.x - l.hx, x1: l.x + l.hx, z0: l.z - l.hz, z1: l.z + l.hz, ground, lane: false, detail: 1, seed: pick(id, 4), ...over };
}
/** Four walls of a box from y0 to y1, their openings by face. */
function walls(o: Out, u: Unit, box: readonly [number, number, number, number], y0: number, y1: number, holes: (k: number, W: number) => Hole[], skip: readonly number[] = []): void {
  for (let k = 0; k < 4; k++) {
    if (skip.includes(k)) continue;
    const f = faceOf(...box, k);
    wallFace(o, { ...u, eaves: y1 }, f, y0, y1, holes(k, f.W), 0);
  }
}
/** A row of tall round-headed windows. */
const row = (W: number, n: number, w: number, y0: number, y1: number, fill: number, deep = 0.06): Hole[] =>
  Array.from({ length: n }, (_, i) => {
    const m = (W * (i + 0.5)) / n;
    return { u0: m - w / 2, u1: m + w / 2, y0, y1, arch: 0.98, deep, fill };
  });

/** A round shaft that narrows as it climbs, with proud courses near its top, sooted: a works' chimney. */
function flue(o: Out, x: number, z: number, y0: number, h: number, r0: number, r1: number, c: C3, seed: number): void {
  const N = 14;
  const ring = (ya: number, yb: number, ra: number, rb: number, part: number, col: C3): void => {
    for (let q = 0; q < N; q++) {
      const [a, b] = [(q / N) * 6.28319, ((q + 1) / N) * 6.28319];
      const m = (a + b) / 2;
      const p = (t: number, r: number, y: number): V => [x + Math.cos(t) * r, y, z + Math.sin(t) * r];
      const s = (ra * 6.28319) / N;
      o.fabric.poly([p(b, ra, ya), p(a, ra, ya), p(a, rb, yb), p(b, rb, yb)], [Math.cos(m), 0, Math.sin(m)], [[(q + 1) * s, ya - y0, 9, h], [q * s, ya - y0, 9, h], [q * s, yb - y0, 9, h], [(q + 1) * s, yb - y0, 9, h]], [seed, part, 0, 0], col);
    }
  };
  const at = (y: number): number => mix(r0, r1, (y - y0) / h);
  const top = y0 + h;
  for (let k = 0; k < 6; k++) ring(y0 + (h * k) / 6, y0 + (h * (k + 1)) / 6, at(y0 + (h * k) / 6), at(y0 + (h * (k + 1)) / 6), PART.stack, c);
  for (const [d, g, e] of [[0.62, 0.03, 0.05], [0.24, 0.03, 0.06], [0.1, 0.06, 0.1]] as const) {
    ring(top - d, top - d + e, at(top - d) + g, at(top - d) + g, PART.stack, c.map((v) => v * 0.8) as unknown as C3);
    o.fabric.poly(Array.from({ length: N }, (_, q): V => [x + Math.cos((q / N) * 6.28319) * (at(top - d) + g), top - d + e, z + Math.sin((q / N) * 6.28319) * (at(top - d) + g)]), [0, 1, 0], Array.from({ length: N }, () => [0, 0, 1, 1]), [seed, d < 0.2 ? PART.iron : PART.stone, 0, 0], d < 0.2 ? [0.01, 0.01, 0.01] : lin(0x7a7468));
  }
}

/** A square tower: stages of stone, belfry lights, a clock, a parapet with corner pinnacles and, for a church, a tall spire. */
function tower(o: Out, u: Unit, cx: number, cz: number, half: number, h: number, spire: number): void {
  const m = o.fabric;
  const box = [cx - half, cx + half, cz - half, cz + half] as const;
  const [y0, y1] = [u.ground, u.ground + h];
  const stone = u.wall.color.map((v) => Math.min(v * 1.15, 1)) as unknown as C3;
  const SP = [u.seed, PART.stone, 0, 0];
  walls(o, u, box, y0 - 1, y1, (_, W) => [
    ...row(W, 1, half * 0.36, y0 + h * 0.3, y0 + h * 0.43, PANE.attic),
    ...row(W, 2, half * 0.44, y0 + h * 0.76, y0 + h * 0.94, PANE.attic, 0.09),
  ]);
  for (let k = 0; k < 4; k++) {
    const f = faceOf(...box, k);
    for (const s of [0.24, 0.5, 0.72]) boss(m, f, -0.03, f.W + 0.03, y0 + h * s, y0 + h * s + 0.045, -0.02, 0.035, SP, stone);
    // Buttresses at the corners, stepping in as they climb.
    for (const e of [0.0, f.W - 0.15]) {
      boss(m, f, e, e + 0.15, y0 - 1, y0 + h * 0.5, 0, 0.17, SP, stone);
      boss(m, f, e, e + 0.15, y0 + h * 0.5, y0 + h * 0.72, 0, 0.09, SP, stone);
    }
    // The clock: a pale dial with its hands, lit from behind at night.
    const [c, y, r] = [f.W / 2, y0 + h * 0.61, half * 0.42];
    const disc = (rr: number, d: number): V[] => Array.from({ length: 20 }, (_, q) => on(f, c + Math.cos((q / 20) * 6.28319) * rr, y + Math.sin((q / 20) * 6.28319) * rr, d));
    m.poly(disc(r * 1.14, 0.012), f.n, disc(1, 0).map(() => [0, 0, 1, 1]), [u.seed, PART.iron, 0, 0], lin(0x23282c));
    o.pane.poly(disc(r, 0.016), f.n, Array.from({ length: 20 }, (_, q) => [0.5 + 0.5 * Math.cos((q / 20) * 6.28319), 0.5 + 0.5 * Math.sin((q / 20) * 6.28319), r * 2, r * 2]), [u.seed, PANE.clock, 0.5, 0], lin(0xd8d2c0), lin(0xffc27c), Array.from({ length: 20 }, () => 0.45));
    // The parapet and its battlements.
    boss(m, f, -0.05, f.W + 0.05, y1 - 0.03, y1 + 0.03, -0.1, 0.06, SP, stone);
    for (let q = 0; q < 5; q++) boss(m, f, (f.W * (q + 0.22)) / 5, (f.W * (q + 0.78)) / 5, y1 + 0.03, y1 + 0.19, -0.06, 0.03, SP, stone);
  }
  m.poly([[box[0], y1, box[2]], [box[1], y1, box[2]], [box[1], y1, box[3]], [box[0], y1, box[3]]], [0, 1, 0], [[0, 0, 1, 1], [1, 0, 1, 1], [1, 1, 1, 1], [0, 1, 1, 1]], [u.seed, PART.lead, 0, 0], LEAD);
  // A needle of n sides from a ring of radius r.
  const needle = (x: number, z: number, y: number, r: number, hh: number, n: number, slates: boolean): void => {
    for (let q = 0; q < n; q++) {
      const [a, b] = [((q - 0.5) / n) * 6.28319, ((q + 0.5) / n) * 6.28319];
      const p = (t: number): V => [x + Math.cos(t) * r, y, z + Math.sin(t) * r];
      const [A, B, C] = [p(b), p(a), [x, y + hh, z] as V];
      const n1 = unit([Math.cos((a + b) / 2) * hh, r, Math.sin((a + b) / 2) * hh]);
      const w = 2 * r * Math.sin(Math.PI / n);
      if (slates) o.roof.poly([A, B, C], n1, [[0, 0, 0, hh], [w, 0, 0, hh], [w / 2, hh, 0, hh]], [u.seed + q * 0.07, 0, 0, 0], lin(0x59626c));
      else m.poly([A, B, C], n1, [[0, 0, 1, 1], [1, 0, 1, 1], [0.5, 1, 1, 1]], SP, stone);
    }
  };
  for (const a of [-1, 1]) for (const b of [-1, 1]) needle(cx + a * (half - 0.03), cz + b * (half - 0.03), y1 + 0.02, 0.1, spire > 0 ? 0.62 : 0.5, 4, false);
  if (spire > 0) {
    needle(cx, cz, y1 + 0.02, half * 0.86, spire, 8, true);
    const tip = y1 + spire;
    tube(m, [[cx, tip - 0.12, cz], [cx, tip + 0.42, cz]], 0.012, lin(0x2b2a26), 0.4);
    tube(m, [[cx - 0.09, tip + 0.24, cz], [cx + 0.09, tip + 0.24, cz]], 0.01, lin(0x2b2a26), 0.4);
  } else {
    // A low lead cap and a flagstaff.
    needle(cx, cz, y1 + 0.02, half * 0.98, half * 0.7, 4, true);
    tube(m, [[cx, y1 + 0.3, cz], [cx, y1 + 1.5, cz]], 0.011, lin(0xb9b3a4), 0.4);
  }
}

function church(o: Out, l: Landmark, id: number, spire: number): void {
  const big = spire > 0;
  const tone = big ? 0xa8987a : 0x938b7e;
  const H = big ? 1.75 : 1.35;
  const u = base(l, id, { wall: { kind: big ? "ashlar" : "rubble", color: lin(tone), band: 0, bandColor: [1, 1, 1] }, roof: { kind: "gable", axis: "z", rise: big ? 1.15 : 0.95, off: 0, sag: 0.02, cover: "slate", color: lin(0x565e68), over: 0.05 } });
  const th = big ? 0.58 : 0.55;
  // The nave, its aisles under their own lean-to roofs, a lower chancel past it, and the tower at its near end.
  const nave: [number, number, number, number] = [l.x - l.hx * 0.52, l.x + l.hx * 0.52, l.z - l.hz * 0.5, l.z + l.hz - 2 * th + 0.05];
  u.eaves = u.ground + H;
  u.floors = 1;
  const NW = nave[1] - nave[0];
  const nu = { ...u, x0: nave[0], x1: nave[1], z0: nave[2], z1: nave[3] };
  const cross = WINDOWS.indexOf("cross");
  walls(o, nu, nave, u.ground - 1, u.eaves, (k, W) => (k < 2 ? row(W, 5, 0.17, u.eaves - 0.5, u.eaves - 0.14, cross) : []));
  roofOf(o, nu, nave, u.eaves, null);
  const aw = l.hx * 0.48;
  for (const s of [-1, 1]) {
    const [a0, a1] = s > 0 ? [nave[1], nave[1] + aw] : [nave[0] - aw, nave[0]];
    const ab: [number, number, number, number] = [a0, a1, nave[2] + 0.1, nave[3] - 0.1];
    const ay = u.ground + H * 0.5;
    walls(o, nu, ab, u.ground - 1, ay, (k, W) => (k === (s > 0 ? 0 : 1) ? row(W, 5, 0.2, u.ground + 0.24, ay - 0.1, cross) : row(W, 1, 0.2, u.ground + 0.24, ay - 0.1, cross)), [s > 0 ? 1 : 0]);
    const [lo, hi] = s > 0 ? [a1 + 0.05, a0] : [a0 - 0.05, a1];
    slope(o, nu, wind([[lo, ay - 0.02, ab[2] - 0.04], [lo, ay - 0.02, ab[3] + 0.04], [hi, ay + 0.34, ab[3] + 0.04], [hi, ay + 0.34, ab[2] - 0.04]]), "lead", LEAD, () => 0, 1);
    for (const k of [2, 3]) {
      const f = faceOf(...ab, k);
      const inner = (k === 2) === s > 0 ? 0 : f.W;
      const tri: V[] = [on(f, 0, ay), on(f, f.W, ay), on(f, inner, ay + 0.34)];
      o.fabric.poly(tri, f.n, tri.map((p) => [0.2, p[1] - u.ground, f.W, H]), [u.seed, PART.wall, WALLS.indexOf(u.wall.kind) + 16, 0], u.wall.color);
    }
    const f = faceOf(...ab, s > 0 ? 0 : 1);
    for (let q = 0; q <= 5; q++) boss(o.fabric, f, (f.W * q) / 5 - 0.045, (f.W * q) / 5 + 0.045, u.ground - 1, ay - 0.12, 0, 0.13, [u.seed, PART.stone, 0, 0], u.wall.color);
  }
  const ch: [number, number, number, number] = [l.x - NW * 0.4, l.x + NW * 0.4, l.z - l.hz, nave[2]];
  const cu = { ...nu, x0: ch[0], x1: ch[1], z0: ch[2], z1: ch[3], eaves: u.ground + H * 0.72, roof: { ...nu.roof, rise: nu.roof.rise * 0.72 } };
  walls(o, cu, ch, u.ground - 1, cu.eaves, (k, W) => (k < 2 ? row(W, 2, 0.18, u.ground + 0.4, cu.eaves - 0.12, cross) : k === 3 ? row(W, 1, 0.5, u.ground + 0.4, cu.eaves + 0.05 - 0.12, cross) : []), [2]);
  roofOf(o, cu, ch, cu.eaves, null);
  tower(o, u, l.x, l.z + l.hz - th, th, big ? 4.3 : 4.0, spire);
}

/** A row of rooflights and a louvred lantern along a long roof's ridge. */
function lantern(o: Out, u: Unit): void {
  const y = u.eaves + u.roof.rise;
  const cx = (u.x0 + u.x1) / 2;
  const L = u.z1 - u.z0;
  const b: [number, number, number, number] = [cx - 0.2, cx + 0.2, u.z0 + L * 0.14, u.z1 - L * 0.14];
  const v: Unit = { ...u, x0: b[0], x1: b[1], z0: b[2], z1: b[3], eaves: y + 0.12, stacks: [], roof: { ...u.roof, rise: 0.16, over: 0.05, sag: 0 }, next: [null, null] };
  walls(o, { ...v, wall: { kind: "boards", color: lin(0x6a655a), band: 0, bandColor: [1, 1, 1] } }, b, y - 0.16, y + 0.12, () => []);
  roofOf(o, v, b, y + 0.12, null);
}

/** One great building into the meshes, turned to its place. */
export function landmarks(o: Out, l: Landmark): void {
  const from = [o.fabric, o.roof, o.pane].map((m) => m.pos.length);
  const id = Math.round((l.x + 40) * 10);
  if (l.kind === "church") church(o, l, id, 3.7);
  else if (l.kind === "tower") church(o, l, id, 0);
  else if (l.kind === "flue") flue(o, l.x, l.z, STREET_LEVEL - 0.6 + hillAt(l.x, l.z), 7.4, 0.36, 0.2, lin(0x8f5340), 0.37);
  else if (l.kind === "flue2") flue(o, l.x, l.z, STREET_LEVEL - 0.6 + hillAt(l.x, l.z), 5.2, 0.29, 0.17, lin(0x7d5140), 0.71);
  else {
    const mill = l.kind === "mill";
    const hall = l.kind === "hall";
    const storey = hall ? 1.15 : mill ? 0.58 : 0.66;
    const floors = hall ? 1 : mill ? 5 : 3;
    const ground = STREET_LEVEL - 0.08 + hillAt(l.x, l.z);
    const u = base(l, id, {
      floors, storey, eaves: ground + floors * storey + 0.1,
      roof: { kind: hall || mill ? "gable" : "hipped", axis: "z", rise: hall ? 1.0 : mill ? 0.62 : 0.6, off: 0, sag: hall ? 0.03 : 0.008, cover: hall || mill ? "slate" : "plain tile", color: hall ? lin(0x535c66) : mill ? lin(0x5d6167) : lin(0x7e4632), over: 0.05 },
      wall: { kind: mill ? "brick" : hall ? "rubble" : "ashlar", color: lin(mill ? 0x8a4c3a : hall ? 0x9b8f7a : 0xb5a688), band: 0, bandColor: [1, 1, 1] },
      win: { kind: mill ? "sash 6/6" : hall ? "cross" : "sash 6/6", w: hall ? 0.24 : 0.2, h: hall ? 0.62 : 0.34, cols: mill ? 14 : 9, paint: lin(0xd9d4c6), surround: mill ? 0 : 2, arch: mill || hall ? 0.3 : 0, shutters: null },
    });
    if (!hall && !mill) u.stacks = [-0.55, 0.55].map((k) => ({ x: l.x, z: l.z + k * l.hz, hx: 0.26, hz: 0.12, y0: u.eaves, y1: u.eaves + 0.95, lean: [0, 0] as [number, number], pots: [[-0.16, 0.1, 0.026], [-0.05, 0.12, 0.026], [0.06, 0.1, 0.026], [0.17, 0.11, 0.026]] as [number, number, number][], alongZ: false, wall: "brick" as const, color: lin(0x82594a) }));
    house(o, u, null);
    if (hall || mill) lantern(o, u);
  }
  if (l.turn) [o.fabric, o.roof, o.pane].forEach((m, k) => m.turn(from[k]!, l.turn, l.x, l.z));
}

const LEAVES: readonly number[] = [0x55692f, 0x47592b, 0x64702f, 0x3f5230, 0x76743a, 0x7d6a34];
/** A grown tree: a trunk that forks, and a crown of a few masses, each a shell of leaf sprays that catch the light by where they stand in
 * the whole crown, over a dark heart. */
export function treeAt(m: Out["fabric"], t: Tree): void {
  const y0 = STREET_LEVEL - 0.14 + hillAt(t.x, t.z);
  const q = Math.floor(t.seed * 99991);
  const r = (k: number): number => pick(q, 3000 + k);
  const { h } = t;
  const bark = lin(0x4b4236);
  const lean = [(r(1) - 0.5) * 0.16 * h, (r(2) - 0.5) * 0.16 * h] as const;
  const fork: V = [t.x + lean[0] * 0.5, y0 + h * 0.38, t.z + lean[1] * 0.5];
  tube(m, [[t.x, y0 - 0.15, t.z], fork], 0.02 * h, bark, 0.4, PART.paint);
  const base0 = lin(LEAVES[Math.floor(r(3) ** 1.4 * LEAVES.length)]!);
  const mid: V = [t.x + lean[0], y0 + h * 0.66, t.z + lean[1]];
  const n = 5 + Math.floor(r(4) * 3);
  for (let b = 0; b < n; b++) {
    const a = (b / n) * 6.28319 + r(10 + b) * 0.9;
    const out = b === 0 ? 0 : h * mix(0.13, 0.2, r(20 + b));
    const c: V = [mid[0] + Math.cos(a) * out, mid[1] + (b === 0 ? h * 0.16 : h * mix(-0.14, 0.1, r(30 + b))), mid[2] + Math.sin(a) * out];
    const R = h * mix(0.13, 0.19, r(40 + b));
    if (b % 2) tube(m, [fork, c], 0.009 * h, bark, 0.4, PART.paint);
    const N = 38;
    for (let k = 0; k < N; k++) {
      const s = (z: number): number => pick(q + b * 131 + k, 3100 + z);
      const y = 1 - (2 * (k + 0.5)) / N;
      const w = Math.sqrt(1 - y * y);
      const g = k * 2.39996 + s(1);
      const d: V = [Math.cos(g) * w, y, Math.sin(g) * w];
      const rr = R * mix(0.72, 1.12, s(2));
      const p: V = [c[0] + d[0] * rr, c[1] + d[1] * rr * 0.86, c[2] + d[2] * rr];
      // It is lit by its place on the whole crown, a little by its own mass.
      const nn = unit([d[0] * 0.8 + ((p[0] - mid[0]) / h) * 2.4 + (s(3) - 0.5) * 0.5, d[1] * 0.8 + ((p[1] - mid[1]) / h) * 2.4 + 0.3, d[2] * 0.8 + ((p[2] - mid[2]) / h) * 2.4 + (s(4) - 0.5) * 0.5]);
      const face = unit([d[0] + (s(5) - 0.5) * 1.1, d[1] + 0.25 + (s(6) - 0.5) * 0.9, d[2] + (s(7) - 0.5) * 1.1]);
      const e = unit([face[2] + 1e-4, 0, -face[0]]);
      const f: V = [face[1] * e[2], face[2] * e[0] - face[0] * e[2], -face[1] * e[0]];
      const z = h * mix(0.035, 0.066, s(8));
      const pt = (i: number): V => {
        const aa = (i / 5) * 6.28319 + s(9) * 6;
        const l = z * mix(0.6, 1.25, pick(q + b * 131 + k, 3200 + i));
        return [p[0] + (e[0] * Math.cos(aa) + f[0] * Math.sin(aa)) * l, p[1] + (e[1] * Math.cos(aa) + f[1] * Math.sin(aa)) * l, p[2] + (e[2] * Math.cos(aa) + f[2] * Math.sin(aa)) * l];
      };
      // Low and inside a crown it is dark.
      const lit = mix(0.42, 1.12, Math.min(Math.max((p[1] - (mid[1] - 0.3 * h)) / (0.6 * h), 0), 1)) * mix(0.75, 1.15, s(10));
      m.leafy([pt(0), pt(1), pt(2), pt(3), pt(4)], face, nn, [s(11), PART.leaf, 0, 0], [base0[0] * lit, base0[1] * lit, base0[2] * lit]);
    }
  }
}
