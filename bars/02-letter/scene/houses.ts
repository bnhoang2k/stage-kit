// The town's houses: five house types, each one instanced draw, and where each house stands. Every number is by eye.
// A house's own frame: its footprint is x and z in [-0.5, 0.5], its walls' top is at y 0 and its walls run 8 down, so a house raised
// up the town's slope still stands on the ground. Its ridge runs along z, so its eaves (and its windows) face x. 1 unit is about 5 m
// in the town, and a house is scaled by its width w (1.5 to 1.8), so a local 0.1 is about 0.8 m.
import type * as T from "three";
import { at, gable, type Part } from "./shapes.js";
import { END_Z, LANE_PLAN } from "./route.js";
import { growTown, type Unit } from "./oldtown.js";

type V = [number, number, number];
/** The surfaces every house type fills, in its geometry's group order. */
export const SLOTS = ["Wall", "Slate", "Clay", "Window", "Dressing", "Iron"] as const;
const [WALL, SLATE, CLAY, WINDOW, DRESSING, IRON] = [0, 1, 2, 3, 4, 5];

/** T1 terrace, T2 detached (hipped), T3 tall land (crow-stepped), T4 cottage row (dormers), T5 parapet front. */
export const HOUSE_TYPES = [0, 1, 2, 3, 4] as const;
export type HouseType = (typeof HOUSE_TYPES)[number];
export const TYPE_NAMES = ["terrace", "detached", "tall land", "cottage row", "parapet front"] as const;

// The storeys: a window's middle sits at y = TOP_ROW - storey * k, the storey's height its type's own (STOREYS), so neighbouring houses'
// rows do not line up. A window is WIN_W wide and its type's WIN_HS tall. The top GEO_ROWS storeys are geometry (a pane and a sill); every storey
// below them, down to the ground floor, the wall's shader draws (coded.ts, wall), from these same numbers (TOWN_GRID).
const TOP_ROW = -0.3;
/** Each type's storey height, local units: the tall land's and the cottage row's low rooms, the terrace's, the detached house's and the parapet front's tall ones. */
const STOREYS = [0.36, 0.4, 0.33, 0.33, 0.4] as const;
const WIN_W = 0.14;
/** Each type's window height: the low-roomed types (storey 0.33) have shorter windows, so a storey keeps as much wall between its
 * window's head margin and the next sill as the 0.36 storey does (about 0.08 local, a third of the window), and the rows do not stack
 * into a ladder. */
const WIN_HS = [0.24, 0.24, 0.19, 0.19, 0.24] as const;
const GEO_ROWS = 4;
/** The ground floor: its height over the street (local units, a little over 3 m) up to the string course over it, and how far the
 * lowest shader row's sill stands above that course. */
const GROUND_FLOOR = 0.44;
const COURSE_GAP = 0.05;
/** The columns of windows on a type's long walls (its eaves' walls, facing x) and on its gable walls (facing z; none on a party wall). */
const LONG_COLS = [[-0.22, 0.22], [-0.22, 0.22], [-0.22, 0.22], [-0.22, 0.22], [-0.3, 0, 0.3]] as const;
const GABLE_COLS = [[], [0], [0], [], []] as const;
/** The town's window grid, for the wall shader (coded.ts): the same numbers the geometry below is built from. */
export const TOWN_GRID = { top: TOP_ROW, storeys: STOREYS, w: WIN_W, h: WIN_HS, geoRows: GEO_ROWS, ground: GROUND_FLOOR, gap: COURSE_GAP, long: LONG_COLS, gable: GABLE_COLS } as const;
/** A house body's walls carry its type in their texture coordinate (u = 2 * (BODY_MARK + type) + u), so the wall shader knows its grid. */
export const BODY_MARK = 20;
const OVER = 0.045; // the eaves' overhang
const THICK = 0.035; // the slates' board
/** A window's own number in its house rides in its texture coordinate: u = 2 * slot + (0..1). The sill under it carries the same number,
 * so the window's shader and the sill's agree on whether the room behind is lit. Slot 0 is no window. Pots carry theirs the same way. */
export const RIDGE_SLOT = 63;
/** A stack's walls carry this number and their house's type (u = 16 + (type + 0.5) / 5, one value over the whole stack), so the wall
 * shader knows a stack from a gable and which roof it rises through (its lead flashing, coded.ts wall). */
const STACK_MARK = 8;

type Build = { THREE: typeof T; parts: Part[]; slot: number; pot: number; storey: number; winH: number; type: HouseType };

function box(b: Build, size: V, p: V, slot: number, r: V = [0, 0, 0]): void {
  b.parts.push({ geo: at(b.THREE, new b.THREE.BoxGeometry(...size), p, r), slot });
}

/** Sets every texture coordinate's u to 2 * n + its old u, and v as it was (n numbers the window or pot). */
function tag(g: T.BufferGeometry, n: number, flat = false): T.BufferGeometry {
  const uv = g.getAttribute("uv") as T.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, 2 * n + (flat ? 0.5 : uv.getX(i)), flat ? 0.5 : uv.getY(i));
  return g;
}

/** Turns a geometry made facing +z (a window, a sill) to face along `face`: 0 is +x, 1 is -x, 2 is +z, 3 is -z. */
const FACE_TURN = [Math.PI / 2, -Math.PI / 2, 0, Math.PI];

/** A sill: its top and front only (it is seen from above and in front), WIN_W + 0.03 long, 0.02 tall, standing 0.035 out. */
function sillGeo(THREE: typeof T): T.BufferGeometry {
  const w = (WIN_W + 0.03) / 2;
  const d = 0.035;
  const h = 0.02;
  const p = [
    // top, facing +y
    -w, 0, 0, -w, 0, d, w, 0, d, -w, 0, 0, w, 0, d, w, 0, 0,
    // front, facing +z
    -w, -h, d, w, -h, d, w, 0, d, -w, -h, d, w, 0, d, -w, 0, d,
  ];
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(new Array(12 * 2).fill(0.5), 2));
  g.computeVertexNormals();
  return g;
}

/** A window on a wall face with its sill under it. `c` is where along the face, `y` its middle, `out` the wall face's distance from 0. */
function windowAt(b: Build, face: number, c: number, y: number, out: number, size: [number, number] = [WIN_W, b.winH]): void {
  const { THREE } = b;
  const n = ++b.slot;
  const turn = FACE_TURN[face]!;
  const dir = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), turn);
  const side = new THREE.Vector3(1, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), turn);
  const p = dir.clone().multiplyScalar(out + 0.003).addScaledVector(side, c);
  b.parts.push({ geo: tag(at(THREE, new THREE.PlaneGeometry(size[0], size[1]), [p.x, y, p.z], [0, turn, 0]), n), slot: WINDOW });
  const s = dir.clone().multiplyScalar(out).addScaledVector(side, c);
  const sill = sillGeo(THREE);
  if (size[0] !== WIN_W) sill.scale(size[0] / WIN_W, 1, 1);
  b.parts.push({ geo: tag(at(THREE, sill, [s.x, y - size[1] / 2 - 0.006, s.z], [0, turn, 0]), n, true), slot: DRESSING });
}

/** Windows on one face: a column at each of `cols`, `rows` storeys down from the top row. */
function storeys(b: Build, face: number, cols: number[], rows: number, out: number, from = 0): void {
  for (let k = from; k < rows; k++) for (const c of cols) windowAt(b, face, c, TOP_ROW - b.storey * k, out);
}

/** A stack on a house type, local units: its section (x, z), its middle (x, z), its foot and its top (the cap's underside), and its pots
 * in a row along x (or along z). */
export type StackDef = { size: readonly [number, number]; at: readonly [number, number]; y0: number; y1: number; pots: number; alongZ: boolean };
/** The stacks of each house type (buildHouse), in one table, so the roof's props (props.ts: aerials, cowls) stand on them. */
export const STACKS: readonly (readonly StackDef[])[] = [
  [{ size: [0.46, 0.12], at: [0, 0.42], y0: 0, y1: 0.42 + 0.2, pots: 4, alongZ: false }],
  [
    { size: [0.2, 0.12], at: [0, -0.3], y0: 0, y1: 0.29 + 0.12, pots: 2, alongZ: false },
    { size: [0.2, 0.12], at: [0, 0.3], y0: 0, y1: 0.29 + 0.12, pots: 2, alongZ: false },
  ],
  [{ size: [0.16, 0.1], at: [0, 0.45], y0: 0.5 - 0.1, y1: 0.5 + 0.26, pots: 3, alongZ: false }],
  [{ size: [0.22, 0.14], at: [-0.05, -0.43], y0: 0, y1: 0.5 + 0.16, pots: 2, alongZ: false }],
  [{ size: [0.62, 0.13], at: [0, 0.42], y0: 0, y1: 0.42, pots: 6, alongZ: false }],
];
/** A stack's cap is this tall over its top; a pot stands on the cap, short and tall in turn. */
export const STACK_CAP = 0.028;
export const POT = { r: 0.022, foot: 0.028, h: [0.11, 0.15] } as const;
/** Where each pot of a stack stands along its row, local units from the stack's middle. */
export function potOffsets(s: StackDef): number[] {
  const len = s.alongZ ? s.size[1] : s.size[0];
  const step = s.pots > 1 ? (len - 0.07) / (s.pots - 1) : 0;
  return Array.from({ length: s.pots }, (_, i) => -((s.pots - 1) * step) / 2 + i * step);
}

/** A chimney stack from y0 up to y1, its cap in stone, and pots in a row along x (`alongZ`: along z), two heights in turn. */
function stack(b: Build, size: readonly [number, number], at0: readonly [number, number], y0: number, y1: number, pots: number, alongZ = false): void {
  const { THREE } = b;
  const [sx, sz] = size;
  const [x, z] = at0;
  // The stack's own number (STACK_MARK) rides in its texture coordinate, so only a stack sooted toward its top, never a gable's apex;
  // and its house's type, so the shader knows the roof it comes through.
  const g = at(THREE, new THREE.BoxGeometry(sx, y1 - y0, sz), [x, (y0 + y1) / 2, z]);
  const uv = g.getAttribute("uv") as T.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setX(i, 2 * STACK_MARK + (b.type + 0.5) / 5);
  b.parts.push({ geo: g, slot: WALL });
  box(b, [sx + 0.03, STACK_CAP, sz + 0.03], [x, y1 + STACK_CAP / 2, z], DRESSING);
  potOffsets({ size, at: at0, y0, y1, pots, alongZ }).forEach((o, i) => {
    const h = POT.h[i % 2]!;
    const g = new THREE.CylinderGeometry(POT.r, POT.foot, h, 8, 1, true);
    b.parts.push({ geo: tag(at(THREE, g, [x + (alongZ ? 0 : o), y1 + STACK_CAP + h / 2, z + (alongZ ? o : 0)]), ++b.pot), slot: CLAY });
  });
}
const stackOf = (b: Build, s: StackDef): void => stack(b, s.size, s.at, s.y0, s.y1, s.pots, s.alongZ);

/** A half-round ridge tile along z over the ridge at height y, `len` long. */
function ridge(b: Build, y: number, len: number, alongX = false, x = 0, z = 0, r = 0.036): void {
  const { THREE } = b;
  const pts: T.Vector2[] = [];
  for (let i = 0; i <= 4; i++) {
    const a = (Math.PI * i) / 4;
    pts.push(new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r * 0.9));
  }
  const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts), { depth: len, bevelEnabled: false, curveSegments: 1 });
  g.translate(0, 0, -len / 2);
  if (alongX) g.rotateY(Math.PI / 2);
  b.parts.push({ geo: tag(at(THREE, g, [x, y - 0.4 * r, z]), RIDGE_SLOT, true), slot: CLAY });
}

/** A gutter under an eave: `x` its side (±), at height y, `len` long along z (or along x with `alongX`). */
function gutter(b: Build, side: number, y: number, len: number, alongX = false, k = 1): void {
  if (alongX) box(b, [len, 0.026 * k, 0.03 * k], [0, y, side], IRON);
  else box(b, [0.03 * k, 0.026 * k, len], [side, y, 0], IRON);
}

/** A downpipe's texture coordinate (u = 2 * PIPE_MARK + u): the iron's shader (coded.ts) draws its socket and bracket at every length. */
export const PIPE_MARK = 30;
/** A cast-iron downpipe: an 8-sided cylinder (round under smooth normals) `h` long, its middle at p, open at both ends, `r` its radius. */
function pipeGeo(THREE: typeof T, r: number, h: number, p: V): T.BufferGeometry {
  return tag(at(THREE, new THREE.CylinderGeometry(r, r, h, 8, 1, true), p), PIPE_MARK);
}
/** A downpipe down a wall face from the gutter at y to the ground (8 down), in the old square pipe's place and bounds. */
function downpipe(b: Build, x: number, z: number, y: number, k = 1): void {
  const h = y + 8;
  b.parts.push({ geo: pipeGeo(b.THREE, 0.008 * k, h, [x, y - h / 2, z]), slot: IRON });
}

/** A pitched roof over walls ±hx wide (x) and ±hz deep (z), rising `rise`: boards, gable ends, ridge tile, two gutters and downpipes. */
function gabled(b: Build, hx: number, hz: number, rise: number, ends = true, pipes = true): number {
  const roof = gable(b.THREE, hx, rise, 2 * hz, OVER, THICK);
  for (const g of roof.slate) b.parts.push({ geo: g, slot: SLATE });
  if (ends) for (const g of roof.wall) b.parts.push({ geo: g, slot: WALL });
  ridge(b, rise + THICK, 2 * (hz + OVER) - 0.02);
  const ye = (-OVER * rise) / hx - THICK - 0.012;
  for (const s of [-1, 1]) gutter(b, s * (hx + OVER - 0.022), ye, 2 * (hz + OVER) - 0.02);
  if (pipes) {
    downpipe(b, hx + 0.012, hz - 0.06, ye);
    downpipe(b, -(hx + 0.012), -(hz - 0.06), ye);
  }
  return ye;
}

/** A closed solid from triangles, each turned to face away from `mid` (the solids here are convex). */
function solid(THREE: typeof T, tris: V[][], mid: V): T.BufferGeometry {
  const p: number[] = [];
  const m = new THREE.Vector3(...mid);
  for (const [a, b, c] of tris as [V, V, V][]) {
    const A = new THREE.Vector3(...a);
    const B = new THREE.Vector3(...b);
    const C = new THREE.Vector3(...c);
    const n = B.clone().sub(A).cross(C.clone().sub(A));
    const out = A.clone().add(B).add(C).multiplyScalar(1 / 3).sub(m);
    p.push(...a, ...(n.dot(out) < 0 ? [...c, ...b] : [...b, ...c]));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(new Array((p.length / 3) * 2).fill(0), 2));
  g.computeVertexNormals();
  return g;
}

/** A hipped roof: four slopes up to a short ridge along z, with a fascia under its eaves. Returns the eaves' height. */
function hipped(b: Build, hx: number, hz: number, rise: number, rl: number): number {
  const o = OVER;
  const oe = (o * (hz - rl)) / hx; // the ends' overhang, so all four eaves are level
  const ye = (-o * rise) / hx;
  const X = hx + o;
  const Z = hz + oe;
  const y2 = ye - THICK;
  const R1: V = [0, rise, -rl];
  const R2: V = [0, rise, rl];
  const A: V = [-X, ye, -Z];
  const B: V = [X, ye, -Z];
  const C: V = [X, ye, Z];
  const D: V = [-X, ye, Z];
  const A2: V = [-X, y2, -Z];
  const B2: V = [X, y2, -Z];
  const C2: V = [X, y2, Z];
  const D2: V = [-X, y2, Z];
  const q = (a: V, c: V, d: V, e: V): V[][] => [[a, c, d], [a, d, e]];
  const top: V[][] = [...q(B, C, R2, R1), ...q(D, A, R1, R2), [A, B, R1], [C, D, R2]];
  const rim: V[][] = [...q(A, B, B2, A2), ...q(B, C, C2, B2), ...q(C, D, D2, C2), ...q(D, A, A2, D2), ...q(A2, B2, C2, D2)];
  b.parts.push({ geo: solid(b.THREE, top, [0, ye - 0.2, 0]), slot: SLATE });
  b.parts.push({ geo: solid(b.THREE, rim, [0, ye - THICK / 2, 0]), slot: SLATE });
  ridge(b, rise + 0.004, 2 * rl + 0.06);
  const yg = y2 - 0.012;
  for (const s of [-1, 1]) {
    gutter(b, s * (X - 0.022), yg, 2 * Z - 0.02);
    gutter(b, s * (Z - 0.022), yg, 2 * X - 0.06, true);
  }
  downpipe(b, hx + 0.016, hz - 0.06, yg);
  downpipe(b, -(hx + 0.016), -(hz - 0.06), yg);
  return yg;
}

/**
 * The tall land's crow-stepped gables, local units. Three steps a side over walls ±HX, the roof rising RISE: the treads
 * at Y1 (out to E, past the long walls, in to S1), Y2 (S1 to S2) and Y3 (the top, ±S2), each step standing 0.05 proud of the roof line.
 * Each tread carries a cap stone CAP tall, overhanging the gable's faces by OZ and its riser by OX; at each foot a skewputt, a squared
 * block jutting PUTT past the wall's end. The wall shader shades the risers under the caps (CROW_MARK), the dressing shader cuts the
 * caps into stones (CROW_STONE).
 */
export const CROW = (() => {
  const hx = 0.35, rise = 0.5, a = 0.05;
  const roofAt = (x: number): number => rise * (1 - Math.abs(x) / hx);
  const s1 = hx * 0.62, s2 = hx * 0.26;
  return { hx, rise, e: hx + 0.02, s1, s2, y1: roofAt(s1) + a, y2: roofAt(s2) + a, y3: rise + a + 0.06, t: 0.06, cap: 0.026, oz: 0.009, ox: 0.014, putt: { out: 0.03, y0: -0.035, y1: 0.03, inn: 0.03 } } as const;
})();
/** A crow gable's wall carries u = 2 * CROW_MARK + 0.5 (its v as the extrusion made it), so the wall shader knows a step's riser. */
export const CROW_MARK = 11;
/** A crow gable's cap stones and skewputts carry v = 4, so the dressing shader cuts them as the steps' stones. */
export const CROW_STONE = 4;

/** A box from (x0, y0, z0) to (x1, y1, z1), its faces as triangles facing out, leaving out the faces named in `drop` ("+x", "-y", ...). */
function openBox(THREE: typeof T, lo: V, hi: V, drop: string[] = []): T.BufferGeometry {
  const p: number[] = [];
  const quad = (a: V, b: V, c: V, d: V): void => void p.push(...a, ...b, ...c, ...a, ...c, ...d);
  const [x0, y0, z0] = lo;
  const [x1, y1, z1] = hi;
  if (!drop.includes("+x")) quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]);
  if (!drop.includes("-x")) quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]);
  if (!drop.includes("+y")) quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]);
  if (!drop.includes("-y")) quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]);
  if (!drop.includes("+z")) quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]);
  if (!drop.includes("-z")) quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
  g.computeVertexNormals();
  return g;
}

/**
 * A crow-stepped gable wall at z (CROW), with a cap stone on each tread and a skewputt at each foot. The wall is the stepped outline
 * extruded through the gable's thickness, less its treads and its foot (the caps and the body cover them). `stackOn`: a stack stands on
 * the apex, so the top step has no cap.
 */
function crowGable(b: Build, z: number, stackOn: boolean): void {
  const { THREE } = b;
  const { e, s1, s2, y1, y2, y3, t, cap, oz, ox, putt } = CROW;
  const pts = [[-e, -0.01], [-e, y1], [-s1, y1], [-s1, y2], [-s2, y2], [-s2, y3], [s2, y3], [s2, y2], [s1, y2], [s1, y1], [e, y1], [e, -0.01]].map(([x, y]) => new THREE.Vector2(x, y));
  const full = at(THREE, new THREE.ExtrudeGeometry(new THREE.Shape(pts), { depth: t, bevelEnabled: false }), [0, 0, z - t / 2]);
  // Keep every triangle but the level ones (the treads, under the caps, and the foot, inside the body).
  const P = full.getAttribute("position"), N = full.getAttribute("normal"), U = full.getAttribute("uv");
  const pos: number[] = [], nor: number[] = [], uv: number[] = [];
  for (let i = 0; i < P.count; i += 3) {
    if (Math.abs(N.getY(i)) > 0.9) continue;
    for (let k = i; k < i + 3; k++) {
      pos.push(P.getX(k), P.getY(k), P.getZ(k));
      nor.push(N.getX(k), N.getY(k), N.getZ(k));
      uv.push(2 * CROW_MARK + 0.5, U.getY(k));
    }
  }
  const wall = new THREE.BufferGeometry();
  wall.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  wall.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  wall.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  b.parts.push({ geo: wall, slot: WALL });
  // The caps: from just under each tread to CAP over it, out past the gable's faces, and past the riser at its outer end. An end that
  // butts on the next step's riser is inside it, and left out.
  const z0 = z - t / 2 - oz, z1 = z + t / 2 + oz, sunk = 0.002;
  for (const s of [-1, 1]) {
    const steps: [number, number, number][] = [[e + ox, s1, y1], [s1 + ox, s2, y2]];
    for (const [xo, xi, y] of steps) {
      const lo = Math.min(s * xo, s * xi), hi = Math.max(s * xo, s * xi);
      b.parts.push({ geo: flatUV(THREE, openBox(THREE, [lo, y - sunk, z0], [hi, y + cap, z1], [s > 0 ? "-x" : "+x"]), 0.5, CROW_STONE), slot: DRESSING });
    }
    // The skewputt: a squared block at the foot of the gable's end, jutting PUTT past it over the eaves; its inner end is in the wall.
    const lo = s > 0 ? e - putt.inn : -e - putt.out, hi = s > 0 ? e + putt.out : -e + putt.inn;
    b.parts.push({ geo: flatUV(THREE, openBox(THREE, [lo, putt.y0, z0], [hi, putt.y1, z1], [s > 0 ? "-x" : "+x"]), 0.5, CROW_STONE), slot: DRESSING });
  }
  if (!stackOn) b.parts.push({ geo: flatUV(THREE, openBox(THREE, [-s2 - ox, y3 - sunk, z0], [s2 + ox, y3 + cap, z1]), 0.5, CROW_STONE), slot: DRESSING });
}

/** A gabled dormer standing out of the +x slope of a roof rising `rise` over ±0.5, at z, with a window. */
function dormer(b: Build, rise: number, z: number): void {
  const { THREE } = b;
  const xf = 0.34; // its front
  const xb = 0.1;
  const y0 = rise * (1 - xf / 0.5) - 0.06;
  const y1 = rise * (1 - xf / 0.5) + 0.2;
  box(b, [xf - xb, y1 - y0, 0.2], [(xf + xb) / 2, (y0 + y1) / 2, z], WALL);
  const roof = gable(THREE, 0.1, 0.08, xf - xb + 0.02, 0.025, 0.02);
  for (const g of [...roof.slate, ...roof.wall]) {
    g.rotateY(Math.PI / 2);
    g.translate((xf + xb) / 2 + 0.01, y1, z);
  }
  for (const g of roof.slate) b.parts.push({ geo: g, slot: SLATE });
  for (const g of roof.wall) b.parts.push({ geo: g, slot: WALL });
  const wy = (y0 + 0.06 + y1) / 2 + 0.005;
  windowAt(b, 0, -z, wy, xf, [0.1, 0.13]);
}

/** Joins parts into one indexed geometry with a group per slot (shapes.ts join, but each part keeps its own index, so a vertex
 * shared by two of its triangles is drawn once: a house's thousands of vertices are drawn twice a frame, for its shadow and its picture). */
function joinIndexed(THREE: typeof T, parts: Part[], slots: number): T.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  const out = new THREE.BufferGeometry();
  for (let k = 0; k < slots; k++) {
    const start = index.length;
    for (const p of parts.filter((q) => q.slot === k)) {
      const g = p.geo;
      if (!g.getAttribute("normal")) g.computeVertexNormals();
      const base = pos.length / 3;
      const n = g.getAttribute("position").count;
      pos.push(...g.getAttribute("position").array);
      nor.push(...g.getAttribute("normal").array);
      const u = g.getAttribute("uv");
      uv.push(...(u ? u.array : new Float32Array(n * 2)));
      if (g.index) for (const i of g.index.array) index.push(base + i);
      else for (let i = 0; i < n; i++) index.push(base + i);
    }
    out.addGroup(start, index.length - start, k);
  }
  out.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  out.setIndex(index);
  return out;
}

/** One house type's geometry, six groups in SLOTS order. */
export function buildHouse(THREE: typeof T, type: HouseType): T.BufferGeometry {
  const b: Build = { THREE, parts: [], slot: 0, pot: 0, storey: STOREYS[type], winH: WIN_HS[type], type };
  const body = (hx: number, hz: number): void => {
    b.parts.push({ geo: tag(at(THREE, new THREE.BoxGeometry(2 * hx, 8, 2 * hz), [0, -4, 0]), BODY_MARK + type), slot: WALL });
  };
  const cols: number[] = [...LONG_COLS[type]];
  const eaves = (hx: number, rows = GEO_ROWS): void => {
    storeys(b, 0, cols.map((c) => -c), rows, hx);
    storeys(b, 1, cols, rows, hx);
  };
  if (type === 0) {
    // Terrace: a steep slate roof, two bays, the party-wall stack across the ridge at one end.
    const rise = 0.42;
    body(0.5, 0.5);
    gabled(b, 0.5, 0.5, rise);
    stackOf(b, STACKS[0]![0]!);
    eaves(0.5);
  } else if (type === 1) {
    // Detached: a low hipped roof, two stacks rising through it, windows on all four faces.
    const rise = 0.29;
    body(0.5, 0.5);
    hipped(b, 0.5, 0.5, rise, 0.16);
    for (const st of STACKS[1]!) stackOf(b, st);
    eaves(0.5);
    storeys(b, 2, [0], GEO_ROWS, 0.5);
    storeys(b, 3, [0], GEO_ROWS, 0.5);
  } else if (type === 2) {
    // Tall land: narrow and steep, crow-stepped gables, a stack on one gable's apex.
    const { hx, rise } = CROW;
    body(hx, 0.5);
    gabled(b, hx, 0.47 - OVER, rise, false);
    // The stack stands on the +z gable's apex (STACKS), so that gable's top step has no cap.
    crowGable(b, 0.47, true);
    crowGable(b, -0.47, false);
    stackOf(b, STACKS[2]![0]!);
    eaves(hx);
    storeys(b, 2, [0], GEO_ROWS, 0.5, 1);
    storeys(b, 3, [0], GEO_ROWS, 0.5, 1);
  } else if (type === 3) {
    // Cottage row: a steep roof with two dormers on one slope, a stack at one end.
    const rise = 0.5;
    body(0.5, 0.5);
    gabled(b, 0.5, 0.5, rise);
    dormer(b, rise, -0.22);
    dormer(b, rise, 0.22);
    stackOf(b, STACKS[3]![0]!);
    eaves(0.5);
  } else {
    // Parapet front: a coped parapet on both eaves hides a low roof; a long party stack with six pots; a stone string course.
    const rise = 0.15;
    body(0.5, 0.5);
    const roof = gable(THREE, 0.45, rise, 0.9, 0, 0.03);
    for (const g of roof.slate) b.parts.push({ geo: g, slot: SLATE });
    for (const g of roof.wall) b.parts.push({ geo: g, slot: WALL });
    for (const s of [-1, 1]) {
      box(b, [0.05, 0.17, 1], [s * 0.475, 0.085, 0], WALL);
      box(b, [0.08, 0.026, 1.03], [s * 0.48, 0.183, 0], DRESSING);
    }
    box(b, [1.02, 0.022, 1.02], [0, -0.09, 0], DRESSING);
    stackOf(b, STACKS[4]![0]!);
    eaves(0.5);
    downpipe(b, 0.516, 0.44, 0.12);
    downpipe(b, -0.516, -0.44, 0.12);
  }
  return joinIndexed(THREE, b.parts, SLOTS.length);
}

/** Where the letter comes down on the landing house's slates (its spine), world units (take.ts ROOF). */
export const LANDING_ROOF: V = [-0.3, -2.42, -27.4];
/** The landing house's own frame: its walls' top at its middle (take.ts places it so). */
export const LANDING_AT: V = [LANDING_ROOF[0] + 0.9, LANDING_ROOF[1] - 1.04, LANDING_ROOF[2] - 0.3];
/** The landing house's brick chimney (shapes.ts chimney): its size and the middle of its foot, world units. Its stack runs from the foot
 * up `size[1]`, a cap over it, and two pots in a row along z (each 0.22 of the stack's depth off its middle). */
export const LANDING_CHIMNEY = { size: [0.6, 1.5, 0.6] as V, base: [LANDING_ROOF[0] + 2, LANDING_ROOF[1] - 0.35, LANDING_ROOF[2] - 1] as V };

/** The landing house (the roof the letter comes down on), in its own frame: its walls ±half wide (x) and ±depth / 2 deep (z), their
 * top at y 0 and their foot 8 down, under `gable(half, rise, depth, over, thick)`. The wall shader (coded.ts) reads the same numbers
 * for the quoins at its corners and the stain under its skews. */
export const LANDING = { half: 2.5, rise: 1.5, depth: 3.4, over: 0.12, thick: 0.05 } as const;
/** A blocked window's infill carries this number in its texture coordinate (u = 20 + u), so the wall shader lays it in other stone. */
const BLOCK_MARK = 10;
/** The landing's dressed stone (its window margins and skews) carries v = 3, so the dressing shader gives it the house's own stone. */
const LANDING_STONE = 3;

/** Sets every texture coordinate to (u, v), keeping nothing of the old (the landing's body and dressed stone). */
function flatUV(THREE: typeof T, g: T.BufferGeometry, u: number, v: number): T.BufferGeometry {
  const n = g.getAttribute("position").count;
  const a: number[] = [];
  for (let i = 0; i < n; i++) a.push(u, v);
  g.setAttribute("uv", new THREE.Float32BufferAttribute(a, 2));
  return g;
}

/**
 * The landing house's body and slates: one solid of stone from the street to the gable's apex (its gable ends are the wall itself,
 * with no seam at the eaves), and the slates of `gable(...)`, unchanged. Groups in SLOTS order.
 */
export function landingHouse(THREE: typeof T): T.BufferGeometry {
  const { half, rise, depth, over, thick } = LANDING;
  const b: Build = { THREE, parts: [], slot: 0, pot: 0, storey: STOREYS[0], winH: WIN_HS[0], type: 0 };
  const shape = new THREE.Shape([[-half, -8], [half, -8], [half, 0], [0, rise], [-half, 0]].map(([x, y]) => new THREE.Vector2(x, y)));
  const body = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, steps: 1 });
  body.translate(0, 0, -depth / 2);
  b.parts.push({ geo: flatUV(THREE, body, 0, 0), slot: WALL });
  for (const g of gable(THREE, half, rise, depth, over, thick).slate) b.parts.push({ geo: g, slot: SLATE });
  return joinIndexed(THREE, b.parts, SLOTS.length);
}

/** A window's dressed margin: a plane `m` wider than the opening on every side, just proud of the wall, behind the window or infill. */
function margin(b: Build, face: number, c: number, y: number, out: number, size: [number, number], m = 0.045): void {
  const { THREE } = b;
  const turn = FACE_TURN[face]!;
  const dir = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), turn);
  const side = new THREE.Vector3(1, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), turn);
  const p = dir.clone().multiplyScalar(out + 0.0015).addScaledVector(side, c);
  const g = at(THREE, new THREE.PlaneGeometry(size[0] + 2 * m, size[1] + 2 * m), [p.x, y, p.z], [0, turn, 0]);
  b.parts.push({ geo: flatUV(THREE, g, 0.5, LANDING_STONE), slot: DRESSING });
}

/** A blocked window: its margin and sill are kept and the opening filled with stone (the wall shader lays it in other courses and
 * shades it under the head and at the jambs, as if it stood back from the margin). */
function blocked(b: Build, face: number, c: number, y: number, out: number, size: [number, number]): void {
  const { THREE } = b;
  const turn = FACE_TURN[face]!;
  const dir = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), turn);
  const side = new THREE.Vector3(1, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), turn);
  const p = dir.clone().multiplyScalar(out + 0.003).addScaledVector(side, c);
  b.parts.push({ geo: tag(at(THREE, new THREE.PlaneGeometry(size[0], size[1]), [p.x, y, p.z], [0, turn, 0]), BLOCK_MARK), slot: WALL });
  const s = dir.clone().multiplyScalar(out).addScaledVector(side, c);
  const sill = sillGeo(THREE);
  sill.scale(size[0] / WIN_W, 1, 1);
  b.parts.push({ geo: flatUV(THREE, at(THREE, sill, [s.x, y - size[1] / 2 - 0.006, s.z], [0, turn, 0]), 0.5, LANDING_STONE), slot: DRESSING });
}

/** A skew: the stone cope along a gable's rake (side ±1 its slope), over the slates' end and standing `proud` above them, with its
 * skewputt (the cope's foot block) at the eave. `z0`, `z1`: its inner and outer edge. A `flush` skew (proud 0) ends with the slates'
 * end, its putt too: nothing of it stands above or beyond the slates. */
function skew(b: Build, side: number, z0: number, z1: number, proud: number, flush = false): void {
  const { THREE } = b;
  const { half, rise, over, thick } = LANDING;
  const a = Math.atan2(rise, half);
  const run = half + over;
  // A standing cope runs a little past the apex, where the two copes meet; a flush one ends where its slates do.
  const ext = flush ? 0 : 0.02;
  const len = run / Math.cos(a) + 2 * ext;
  const h = thick + proud + 0.005; // from just under the board's foot to `proud` above its top
  const zc = (z0 + z1) / 2;
  const up = new THREE.Vector3(side * Math.sin(a), Math.cos(a), 0);
  const mid = new THREE.Vector3((side * run) / 2 - side * ext * Math.cos(a), rise - (run / 2) * Math.tan(a) + ext * Math.sin(a), 0).addScaledVector(up, h / 2 - 0.005);
  const g = at(THREE, new THREE.BoxGeometry(len, h, Math.abs(z1 - z0)), [mid.x, mid.y, zc], [0, 0, -side * a]);
  b.parts.push({ geo: flatUV(THREE, g, 0.5, LANDING_STONE), slot: DRESSING });
  // The skewputt: a squared block at the cope's foot, as proud as the cope, set on the wallhead's corner.
  const ye = rise * (1 - run / half);
  const putt = flush
    ? at(THREE, new THREE.BoxGeometry(0.16, 0.13, Math.abs(z1 - z0)), [side * (run - 0.08), ye + thick - 0.065, zc])
    : at(THREE, new THREE.BoxGeometry(0.16, 0.13, Math.abs(z1 - z0) + 0.01), [side * (run - 0.08), ye + thick + proud - 0.065, zc + 0.002 * Math.sign(zc)]);
  b.parts.push({ geo: flatUV(THREE, putt, 0.5, LANDING_STONE), slot: DRESSING });
}

/** A tie-plate: the round iron end of a tie rod through the wall, on a face at `c` along it and height y. */
function tiePlate(b: Build, face: number, c: number, y: number, out: number): void {
  const { THREE } = b;
  const turn = FACE_TURN[face]!;
  const dir = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), turn);
  const side = new THREE.Vector3(1, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), turn);
  const p = dir.clone().multiplyScalar(out + 0.006).addScaledVector(side, c);
  const g = new THREE.CylinderGeometry(0.03, 0.034, 0.01, 10);
  g.rotateX(Math.PI / 2);
  b.parts.push({ geo: at(THREE, g, [p.x, y, p.z], [0, turn, 0]), slot: IRON });
  const boss = new THREE.CylinderGeometry(0.012, 0.012, 0.03, 6);
  boss.rotateX(Math.PI / 2);
  b.parts.push({ geo: at(THREE, boss, [p.x, y, p.z], [0, turn, 0]), slot: IRON });
}

/**
 * What the landing house gains, in its own frame (LANDING), without moving its slates: a ridge of tiles, a gutter and downpipe on the
 * side away from the lane, two storeys of windows with sills and dressed margins on both long walls, and on each gable end: skew copes
 * along both rakes with skewputts at the eaves, two windows to a storey (one of them blocked), a small attic light high in the gable,
 * and two tie-plates. The lane side has no gutter: the letter slides off that eave (15.7 to 16.4 s) and would pass through it. The
 * skews stand 0.025 above the slates and lie only over the slates' ends (z over 1.72), well clear of the letter's slide (z under 0.6).
 */
export function landingDressing(THREE: typeof T): T.BufferGeometry {
  const { half, rise, depth, over, thick } = LANDING;
  const b: Build = { THREE, parts: [], slot: 0, pot: 0, storey: STOREYS[0], winH: WIN_HS[0], type: 0 };
  ridge(b, rise + thick, depth + 2 * over - 0.06, false, 0, 0, 0.07);
  const ye = (-over * rise) / half - thick - 0.03;
  gutter(b, half + over - 0.05, ye, depth + 2 * over - 0.04, false, 1.8);
  downpipe(b, half + 0.03, depth / 2 - 0.15, ye, 2);
  const W: [number, number] = [0.24, 0.4];
  for (const face of [0, 1])
    for (const y of [-0.55, -1.15])
      for (const c of [-1.2, -0.4, 0.4, 1.2]) {
        margin(b, face, c, y, half, W);
        windowAt(b, face, c, y, half, W);
      }
  // The gable ends (face 2 is +z, toward the camera's way in; face 3 is -z). Along the face, c runs +x on face 2 and -x on face 3.
  for (const face of [2, 3]) {
    const zs = face === 2 ? 1 : -1;
    const out = depth / 2;
    // The attic storey sits in the gable, then the storeys of the long walls. One opening in each storey is blocked, never both.
    const rows: [number, number[], number][] = [
      [0.34, [-0.62, 0.62], face === 2 ? 1 : 0],
      [-0.55, [-0.95, 0.95], face === 2 ? 0 : 1],
      [-1.15, [-0.95, 0.95], -1],
    ];
    for (const [y, cols, blockAt] of rows)
      cols.forEach((c, k) => {
        const size: [number, number] = y > 0 ? [0.22, 0.34] : W;
        margin(b, face, c, y, out, size);
        if (k === blockAt) blocked(b, face, c, y, out, size);
        else windowAt(b, face, c, y, out, size);
      });
    // A small attic light high in the gable.
    margin(b, face, 0, 0.92, out, [0.13, 0.17], 0.035);
    windowAt(b, face, 0, 0.92, out, [0.13, 0.17]);
    // Two tie-plates at the attic floor, either side.
    for (const c of [-1.55, 1.55]) tiePlate(b, face, c, 0.02, out);
    // The far gable's skews: from just outside the gable's face, over the slates' overhang, to just past the slates' end. The near
    // gable's are flush with the slates (landingSkews).
    if (face === 3) for (const s of [-1, 1]) skew(b, s, zs * (out + 0.02), zs * (out + over + 0.006), 0.025);
  }
  // Every dressed stone here (sills too) is the house's own stone: v marks it, u keeps a sill's window number.
  for (const p of b.parts) {
    if (p.slot !== DRESSING) continue;
    const uv = p.geo.getAttribute("uv") as T.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setY(i, LANDING_STONE);
  }
  return joinIndexed(THREE, b.parts, SLOTS.length);
}

/**
 * The near gable's skews (face 2, toward the camera's way in), in the landing's frame: flush with the slates over their ends, from just
 * outside the gable's face to the slates' end, with their skewputts. The camera comes down over this gable (12.3 to 13.5 s); standing
 * above the slates, the copes brought it up to 0.026 nearer the house than before they were set flush. Flush, nothing of them is nearer the camera
 * than the slates' own end. Their tops lie in the slates' top plane, so take.ts draws them a few depth steps nearer, and where the two
 * meet the stone shows. Dressing only (the house's own stone, v = LANDING_STONE).
 */
export function landingSkews(THREE: typeof T): T.BufferGeometry {
  const { depth, over } = LANDING;
  const b: Build = { THREE, parts: [], slot: 0, pot: 0, storey: STOREYS[0], winH: WIN_HS[0], type: 0 };
  const out = depth / 2;
  for (const s of [-1, 1]) skew(b, s, out + 0.02, out + over, 0, true);
  return joinIndexed(THREE, b.parts, SLOTS.length);
}

// ---- where each house stands ----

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
export function runOf(x: number, z: number): [number, number] {
  const col = Math.floor((x - 0.4) / 2.3 + 5.5 + 0.5);
  const row = Math.floor((-z - 6.5) / 2.5 + 0.5);
  return [col, Math.floor(row / 3)];
}

/** The houses that stand inside the lane's walls: their eaves (and windows) must face the lane. */
export const LANE_WALLS = [99, 111, 123, 135, 125, 137, 149];

/**
 * Where every house stands. The first generator (seed 7) is drawn exactly as the town always drew it (six draws a house, 300
 * houses), so every place, height and width is unchanged, and the night's stars, drawn next from the same generator, stay put.
 * A second generator (seed 101) picks each house's type, its turn and its shrink. A house only ever shrinks inside its old box.
 */
/** real: `?look=real`, the varied town. Without it the layout is the take's. */
export function townLayout(roof: V, outletZ: number, real = false): { houses: HouseAt[]; rnd: () => number } {
  let seed = 7;
  const rnd = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
  let seed2 = 101;
  const r2 = (): number => (seed2 = (seed2 * 16807) % 2147483647) / 2147483647;
  const houses: HouseAt[] = [];
  for (let i = 0; i < 300; i++) {
    const row = Math.floor(i / 12);
    const col = (i % 12) - 5.5;
    const x = col * 2.3 + (rnd() - 0.5) * 0.5 + 0.4;
    const z = -6.5 - row * 2.5 + (rnd() - 0.5) * 0.5;
    const side = Math.max(0, Math.abs(x - 0.4) - 1.6);
    const top = -3.3 - rnd() * 0.5 + Math.min(side * (0.28 + 0.3 * rnd()), 2.6);
    const w = 1.5 + rnd() * 0.3;
    const turn = rnd() > 0.5 ? Math.PI / 2 : 0;
    // No house stands inside the one the letter lands on.
    const onRoof = Math.abs(x - roof[0] - 0.9) < 3.6 && Math.abs(z - roof[2] + 0.3) < 2.9;
    // Nor in the lane it falls into (street.ts), nor over the culvert's run to its outlet: their walls cut through the pipe.
    const inLane = x > -4.4 && x < -1.5 && z > outletZ - 1.9 && z < -15;
    const [rc, band] = runOf(x, z);
    houses.push({ i, row, col: i % 12, x, z, top, w, sx: 1, sy: 1, sz: 1, turn, type: 1, stand: !(onRoof || inLane), run: rc + ":" + band, lower: 0 });
  }
  // Terrace runs: standing houses next to each other in one column and one band. About a third of the bands stay single houses,
  // and a run of three loses one end now and then, so terraces, detached houses and cottages mix.
  const bands = new Map<string, HouseAt[]>();
  for (const h of houses) if (h.stand) bands.set(h.run, [...(bands.get(h.run) ?? []), h]);
  const runs = new Map<HouseAt, HouseAt[]>();
  for (const members of bands.values()) {
    const [a, b] = [r2(), r2()];
    if (members.length < 2 || a < 0.36) continue;
    const run = members.length === 3 && b < 0.3 ? members.slice(b < 0.15 ? 1 : 0, b < 0.15 ? 3 : 2) : members;
    for (const h of run) runs.set(h, run);
  }
  let tall = 0;
  const standing = houses.filter((h) => h.stand).length;
  for (const h of houses) {
    // Every house draws the same number of times from the second generator, so one house's pick never moves another's.
    const [a, b, c, d, e, f, g] = [r2(), r2(), r2(), r2(), r2(), r2(), r2()];
    if (!h.stand) continue;
    const run = runs.get(h) ?? [];
    const inRun = run.length > 1;
    const end = inRun && (run[0] === h || run[run.length - 1] === h);
    if (inRun) {
      // The run's own kind, terrace or parapet front, from the run's first house, so the whole run agrees.
      const first = run[0]!;
      const kind = (first.i * 0.618034) % 1 < 0.66 ? 0 : 4;
      h.type = end && a < 0.3 && tall + 1 <= 0.12 * standing ? 2 : kind;
      h.turn = b < 0.5 ? 0 : Math.PI;
    } else {
      h.type = a < 0.5 ? 1 : 3;
    }
    if (LANE_WALLS.includes(h.i)) h.turn = b < 0.5 ? 0 : Math.PI;
    if (h.type === 2) tall++;
    // The lane's walls keep their old footprint, so the lane is as wide and as closed as it was.
    const lane = LANE_WALLS.includes(h.i);
    h.sx = lane ? 1 : 0.88 + 0.12 * c;
    h.sz = lane ? 1 : inRun ? 0.96 + 0.04 * d : 0.9 + 0.1 * d;
    h.sy = 0.85 + 0.15 * e;
    if (h.type === 3) {
      h.lower = 0.25 + 0.2 * f;
      h.top -= h.lower * h.w;
    }
    void g;
  }
  if (real) growTown(houses);
  return { houses, rnd };
}

/** The instance matrix of a house: at its place, turned, scaled by its width on each axis. */
export function houseMatrix(THREE: typeof T, h: HouseAt): T.Matrix4 {
  return new THREE.Matrix4().compose(
    new THREE.Vector3(h.x, h.top, h.z),
    new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), h.turn),
    new THREE.Vector3(h.sx * h.w, h.sy * h.w, h.sz * h.w),
  );
}

// ---- the lane's fronts ----

/** The street's level: the lane's pavement top (street.ts, STREET_Y + 0.13), so a house's ground floor, its plinth and its doors stand
 * on it and are not buried under the pavement (the ground's own top, take.ts, is 0.13 lower and seen nowhere else). */
export const STREET_LEVEL = -8.82;
/** The setts' top (street.ts, STREET_Y + 0.09). The lane has its pavement on one side only: the houses across from it stand on the
 * setts, 0.04 lower, and their doors, pends and plinths come down to them. */
export const SETT_LEVEL = -8.86;
/** The street a lane house's front stands on, from where the house stands: the setts across the lane, else the pavement. */
export function streetUnder(x: number): number {
  return x < LANE_MID ? SETT_LEVEL : STREET_LEVEL;
}
/** A plinth's stone carries v = 2 (coded.ts, dressing): droved and darker, splashed from the street. */
const PLINTH_STONE = 2;
/** The lane's middle, across x (townLayout's lane, x -4.4 to -1.5): a lane house's front is the long wall that faces it. */
export const LANE_MID = -2.95;

/** A house's column and row in the old grid, from its place, as the wall shader works them out (in whole numbers, exact in a float). */
function gridOf(x: number, z: number): [number, number] {
  return [Math.floor((x - 0.4) / 2.3 + 6), Math.floor((-z - 6.5) / 2.5 + 0.5)];
}

/** What stands in a ground-floor bay (0 a door, 1 a pend, 2 a barred window, 3 a blocked opening, 4 a window): a door in the first bay,
 * then by the house's column and row and the bay's number along the face, by whole-number arithmetic (the wall shader, coded.ts, works
 * out the same). Along the lane that gives two pends, a blocked opening, two barred windows and two plain ones. */
export function groundBay(col: number, row: number, bay: number): number {
  if (bay === 0) return 0;
  return [1, 3, 2, 4, 2][(col * 5 + row * 7 + bay * 3) % 5]!;
}

/** The rows of shader windows on a house: the storeys from GEO_ROWS down to the lowest whose window clears the ground floor. */
export function shaderRows(type: HouseType, ground: number): number[] {
  const rows: number[] = [];
  for (let k = GEO_ROWS; ; k++) {
    const y = TOP_ROW - STOREYS[type] * k;
    if (y - WIN_HS[type] / 2 < ground + GROUND_FLOOR + COURSE_GAP) return rows;
    rows.push(k);
  }
}

/** The ground floor's plinth (local units, its top over the street) and a door's step. The ground-floor openings' sizes, [width, height]:
 * a door stands on its step, a pend on the street, a window's sill WIN_SILL over the plinth. */
const PLINTH = 0.06;
const STEP = 0.025;
const WIN_SILL = 0.07;
/** The dressed margin round a door or a pend (its jambs and head), local units; the plinth stops at it. */
const DOOR_MARGIN = 0.022;
export const GROUND_OPENINGS = { door: [0.12, 0.27], pend: [0.2, 0.32], window: [WIN_W, 0.2], plinth: PLINTH, step: STEP, sill: WIN_SILL, margin: DOOR_MARGIN } as const;

/** A ledge on a wall face: a box `w` wide along the face, `h` tall, standing `d` out of it, its top at y; every face but its back. */
function ledge(b: Build, face: number, out: number, s: number, y: number, w: number, h: number, d: number, slot: number): void {
  const { THREE } = b;
  const g = new THREE.BoxGeometry(w, h, d);
  // A box's faces in three.js order: +x, -x, +y, -y, +z, -z (two triangles each); its back (-z, against the wall) is dropped.
  g.setIndex([...g.index!.array].slice(0, 30));
  const turn = FACE_TURN[face]!;
  const dir = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), turn);
  const side = new THREE.Vector3(1, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), turn);
  const p = dir.clone().multiplyScalar(out + d / 2).addScaledVector(side, s);
  b.parts.push({ geo: at(THREE, g, [p.x, y - h / 2, p.z], [0, turn, 0]), slot });
}

/**
 * The lane's fronts: what stands out of the lane houses' street walls (LANE_WALLS) below the geometric storeys, as one geometry in
 * the world's frame: a stone sill under every shader window, a plinth (broken at each door and pend), a string course over the ground
 * floor, an architrave at each door or pend and a step on the street at each door, iron bars over the barred windows, and a downpipe
 * between the bays. The openings themselves are the wall shader's (coded.ts), from the same grid. Nothing stands more than 0.015 (local) out of a wall, inside the sills' old 0.035, so the
 * lane is as wide as it was. Every piece's u is 0.5 (no window number, so no sill glows); v is 0.5, or PLINTH_STONE on a plinth.
 */
export function laneFronts(THREE: typeof T, houses: HouseAt[]): T.BufferGeometry {
  const all: Part[] = [];
  const plinths = new Set<T.BufferGeometry>();
  const pipes = new Set<T.BufferGeometry>();
  for (const h of houses) {
    if (!h.stand || !LANE_WALLS.includes(h.i)) continue;
    const b: Build = { THREE, parts: [], slot: 0, pot: 0, storey: STOREYS[h.type], winH: WIN_HS[h.type], type: h.type };
    const hx = h.type === 2 ? 0.35 : 0.5;
    const face = Math.sign(LANE_MID - h.x) * Math.cos(h.turn) > 0 ? 0 : 1;
    // Along the face: the geometry's `side` runs the way the wall shader's tangent does (cross(up, normal)), so a column c sits at s = c.
    // The ground floor's datum (its plinth, string course and openings are set from it, as the shader sets them) and the street the
    // front stands on (the same, or the setts a little under it): every piece that reaches the ground reaches the street.
    const yG = (STREET_LEVEL - h.top) / (h.w * h.sy);
    const yS = (streetUnder(h.x) - h.top) / (h.w * h.sy);
    const [col, row] = gridOf(h.x, h.z);
    const cols = [...LONG_COLS[h.type]].sort((a, c) => a - c);
    // Sills under the shader's windows, their tops at the opening's foot.
    for (const k of shaderRows(h.type, yG)) for (const c of cols) ledge(b, face, hx, c, TOP_ROW - b.storey * k - b.winH / 2, WIN_W + 0.03, 0.022, 0.015, DRESSING);
    // The string course over the ground floor.
    ledge(b, face, hx, 0, yG + GROUND_FLOOR, 1.0, 0.028, 0.012, DRESSING);
    // The plinth (its stone marked: see below), broken at each door and pend: it runs between their architraves, and a door's step
    // and a pend's way in come down to the street itself.
    const gaps: [number, number][] = [];
    cols.forEach((c, bay) => {
      const kind = groundBay(col, row, bay);
      const y0 = yG + PLINTH;
      if (kind <= 1) {
        // A door (on a step up from the street) or a pend (from the street itself): an architrave round it, jambs and head, the jambs
        // down to the step or the street.
        const [w, h0] = kind === 0 ? GROUND_OPENINGS.door : GROUND_OPENINGS.pend;
        const y0 = yS + (kind === 0 ? STEP : 0);
        const ht = h0 + yG - yS;
        const m = DOOR_MARGIN;
        gaps.push([c - w / 2 - m, c + w / 2 + m]);
        ledge(b, face, hx, c, y0 + ht + m, w + 2 * m, m, 0.008, DRESSING);
        for (const sx of [-1, 1]) ledge(b, face, hx, c + sx * (w / 2 + m / 2), y0 + ht, m, ht, 0.008, DRESSING);
        // The door's step: one stone the width of the architrave and a little more, on the pavement (its foot under it).
        if (kind === 0) {
          ledge(b, face, hx, c, y0, w + 2 * m + 0.02, STEP + 0.01, 0.015, DRESSING);
          plinths.add(b.parts[b.parts.length - 1]!.geo);
        }
      } else if (kind === 2) {
        // A barred window: three bars and a rail, in iron, just out of the opening.
        const [w, ht] = GROUND_OPENINGS.window;
        const ym = y0 + WIN_SILL + ht / 2;
        for (const bx of [-0.3, 0, 0.3]) ledge(b, face, hx, c + bx * w, ym + ht / 2, 0.007, ht, 0.006, IRON);
        ledge(b, face, hx, c, ym + 0.004, w, 0.007, 0.006, IRON);
        ledge(b, face, hx, c, y0 + WIN_SILL, w + 0.03, 0.022, 0.015, DRESSING);
      } else if (kind === 4) {
        ledge(b, face, hx, c, y0 + WIN_SILL, GROUND_OPENINGS.window[0] + 0.03, 0.022, 0.015, DRESSING);
      }
    });
    // The plinth's runs between the gaps, along the face from end to end (-0.5 to 0.5).
    gaps.sort((a, c) => a[0] - c[0]);
    let from = -0.5;
    for (const [a, c] of [...gaps, [0.5, 0.5] as [number, number]]) {
      if (a - from > 1e-3) {
        ledge(b, face, hx, (from + a) / 2, yG + PLINTH, a - from, yG + PLINTH - yS + 0.02, 0.012, DRESSING);
        plinths.add(b.parts[b.parts.length - 1]!.geo);
      }
      from = Math.max(from, c);
    }
    // A downpipe between each two bays, from the gutter to the street, standing 0.002 off the wall on its brackets and no further out
    // than the sills (0.015).
    const ye = -0.09;
    const out = face === 0 ? 1 : -1;
    for (let k = 0; k + 1 < cols.length; k += 2) {
      // Along the face, ledge()'s side runs -z on face 0 (+x) and +z on face 1 (-x).
      const s = (cols[k]! + cols[k + 1]!) / 2;
      b.parts.push({ geo: pipeGeo(THREE, 0.0065, ye - yS, [out * (hx + 0.0085), (ye + yS) / 2, -out * s]), slot: IRON });
      pipes.add(b.parts[b.parts.length - 1]!.geo);
    }
    const m = houseMatrix(THREE, h);
    for (const p of b.parts) all.push({ geo: p.geo.applyMatrix4(m), slot: p.slot });
  }
  for (const p of all) {
    const uv = p.geo.getAttribute("uv") as T.BufferAttribute;
    if (pipes.has(p.geo)) continue;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5, plinths.has(p.geo) ? PLINTH_STONE : 0.5);
  }
  return joinIndexed(THREE, all, SLOTS.length);
}

// ---- the houses' feet on the ground (the lane floor and the closes darken toward them) ----

/** A house's footprint on the ground, in the world's frame: its middle (x, z), its half extents across x and z, and its walls' top. */
export type Foot = { x: number; z: number; hx: number; hz: number; top: number };
/** A standing house's footprint: its body (half 0.5 across its long walls, 0.35 on a tall land, half 0.5 along them), turned and scaled. */
export function footOf(h: HouseAt): Foot {
  const side = h.type === 2 ? 0.35 : 0.5;
  const rot = Math.abs(Math.sin(h.turn)) > 0.5;
  return { x: h.x, z: h.z, hx: (rot ? 0.5 : side) * h.w * (rot ? h.sz : h.sx), hz: (rot ? side : 0.5) * h.w * (rot ? h.sx : h.sz), top: h.top };
}
/** The landing house's footprint (take.ts sets it at the roof the letter lands on, `roof`, the slates' spine): LANDING's half width across
 * x, half its depth along z, its walls' top under the spine. */
export function landingFoot(roof: readonly [number, number, number]): Foot {
  return { x: roof[0] + 0.9, z: roof[2] - 0.3, hx: LANDING.half, hz: LANDING.depth / 2, top: roof[1] - 1.04 };
}
/** A lane front's foot: [z near, z far, x of its face, its eaves' y]. */
export type LaneFoot = readonly [number, number, number, number];
/** How many fronts each side of the lane can hold (the lane floor's shader reads this many, coded.ts LANE). */
export const LANE_FEET_N = 8;
/**
 * The fronts that stand along the lane, each side near to far (z falling), from the town's layout: on the setts' side every standing
 * house whose middle lies beyond the setts' edge (LANE_PLAN.road) and whose lane face stands within a unit of it, on the pavement's side
 * the same beyond HOUSE_BACK, and the landing house (its wall is the pavement's edge, KERB); each only if it reaches along the lane
 * (LANE_PLAN.nearZ to END_Z). The lane floor's shader darkens the paving by its distance to the nearest face's foot and lets in the sky
 * between the two sides' mean faces and eaves.
 */
export function laneFeet(houses: readonly HouseAt[], roof: readonly [number, number, number]): { setts: LaneFoot[]; pavement: LaneFoot[] } {
  const setts: LaneFoot[] = [];
  const pavement: LaneFoot[] = [];
  const along = (f: Foot): boolean => f.z - f.hz < LANE_PLAN.nearZ && f.z + f.hz > END_Z;
  for (const h of houses) {
    if (!h.stand) continue;
    const f = footOf(h);
    if (!along(f)) continue;
    // The old town's cells meet, so two of them reach past the lane's ends by a hand: they are not its fronts.
    if (h.units && Math.min(f.z + f.hz, LANE_PLAN.nearZ) - Math.max(f.z - f.hz, END_Z) < 0.5) continue;
    if (f.x < LANE_PLAN.road && f.x + f.hx > LANE_PLAN.road - 1) setts.push([f.z + f.hz, f.z - f.hz, f.x + f.hx, f.top]);
    if (f.x > LANE_PLAN.houseBack && f.x - f.hx < LANE_PLAN.houseBack + 1) pavement.push([f.z + f.hz, f.z - f.hz, f.x - f.hx, f.top]);
  }
  const l = landingFoot(roof);
  pavement.push([l.z + l.hz, l.z - l.hz, l.x - l.hx, l.top]);
  for (const side of [setts, pavement]) {
    side.sort((a, b) => b[0] - a[0]);
    if (side.length > LANE_FEET_N) throw new Error("bar 02: more lane fronts on one side than the lane floor's shader reads");
  }
  return { setts, pavement };
}
/** The town's grid of footprints for the ground's shader (coded.ts YARD), one texel a house at its place in the old grid (column i % 12,
 * row i / 12): its middle x and z, its half extents packed as floor(hx * 1000) + hz (0 for a house that does not stand), its walls' top. */
export const GROUND_GRID = { cols: 12, rows: 25 } as const;
export function groundFeet(houses: readonly HouseAt[]): Float32Array<ArrayBuffer> {
  const d = new Float32Array(GROUND_GRID.cols * GROUND_GRID.rows * 4);
  for (const h of houses) {
    if (!h.stand) continue;
    const f = footOf(h);
    d.set([f.x, f.z, Math.floor(f.hx * 1000) + Math.min(f.hz, 0.999), f.top], h.i * 4);
  }
  return d;
}

// ---- the lane's faces, for what stands against them (props.ts) ----

/** A lane front's ground-floor bay: its middle along the lane (z), what stands in it (groundBay), and the half width of its opening with
 * its margin, world units. */
export type LaneBay = { z: number; kind: number; half: number };
/**
 * A lane house's street face in the world's frame, as laneFronts and the wall shader set it out: the face's x, which way the lane lies
 * from it (out, +1 toward +x), its ends along z, the street it stands on and the datum its ground floor is set from (world y), the top of
 * its string course, its ground-floor bays (a door's step stands out a little more than its margin: `step`, half its width), the z of
 * each downpipe, and the house's scale (w times sy, local to world up the face).
 */
export type LaneFace = { i: number; x: number; out: number; z0: number; z1: number; street: number; datum: number; course: number; bays: LaneBay[]; pipes: number[]; step: number; up: number };
export function laneFaces(THREE: typeof T, houses: readonly HouseAt[]): LaneFace[] {
  const faces: LaneFace[] = [];
  for (const h of houses) {
    if (!h.stand || !LANE_WALLS.includes(h.i)) continue;
    const hx = h.type === 2 ? 0.35 : 0.5;
    const face = Math.sign(LANE_MID - h.x) * Math.cos(h.turn) > 0 ? 0 : 1;
    const m = houseMatrix(THREE, h);
    // Along the face, as laneFronts: local (hx, y, -s) on face 0, (-hx, y, s) on face 1.
    const world = (s: number, y = 0): T.Vector3 => new THREE.Vector3(face === 0 ? hx : -hx, y, face === 0 ? -s : s).applyMatrix4(m);
    const [col, row] = gridOf(h.x, h.z);
    const cols = [...LONG_COLS[h.type]].sort((a, c) => a - c);
    const up = h.w * h.sy;
    const yG = (STREET_LEVEL - h.top) / up;
    const a = world(-0.5);
    const b = world(0.5);
    const bays = cols.map((c, bay) => {
      const kind = groundBay(col, row, bay);
      const w = kind === 0 ? GROUND_OPENINGS.door[0] : kind === 1 ? GROUND_OPENINGS.pend[0] : GROUND_OPENINGS.window[0];
      return { z: world(c).z, kind, half: (w / 2 + (kind <= 1 ? DOOR_MARGIN : 0.024)) * h.w };
    });
    const pipes: number[] = [];
    for (let k = 0; k + 1 < cols.length; k += 2) pipes.push(world((cols[k]! + cols[k + 1]!) / 2).z);
    faces.push({
      i: h.i,
      x: a.x,
      out: Math.sign(LANE_MID - a.x),
      z0: Math.max(a.z, b.z),
      z1: Math.min(a.z, b.z),
      street: streetUnder(h.x),
      datum: STREET_LEVEL,
      course: h.top + (yG + GROUND_FLOOR) * up,
      bays,
      pipes,
      step: ((GROUND_OPENINGS.door[0] + 2 * DOOR_MARGIN + 0.02) / 2) * h.w,
      up,
    });
  }
  return faces;
}
