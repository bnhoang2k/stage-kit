// `?look=real` only: the shapes of the street's life (lifeplan.ts places them, life.ts draws them). Each shape is written in metres with
// its foot at y 0, its front to +z and, for a piece that hangs on a wall, the wall at z 0. Edges are chamfered and boards have
// thickness, so they catch the light as made things do. Every piece goes into one merged geometry. Every number is by eye.
import type * as T from "three";
import { SIGN_UV, type SignName } from "./lifesigns.js";

type V = [number, number, number];

/** A hash of two whole numbers, 0 to 1 (integer arithmetic, the same on every machine). */
export function lifeHash(i: number, salt: number): number {
  let h = (Math.imul(i, 374761393) + Math.imul(salt, 668265263) + 1013904223) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** What a surface is made of: the shader (life.ts) wears each its own way. */
export const KIND = { paint: 0, wood: 1, iron: 2, cloth: 3, leaf: 4, stone: 5, print: 6 } as const;
/** A surface: colour (sRGB), roughness, metalness, kind, its own glow (linear, over the colour), and its picture on the sign atlas. */
export type Skin = { c: number; r?: number; m?: number; k?: keyof typeof KIND; g?: number; uv?: SignName };

const wood = (c: number): Skin => ({ c, r: 0.78, k: "wood" });
const paint = (c: number, r = 0.5): Skin => ({ c, r, k: "paint" });
const iron = (c = 0x26292a): Skin => ({ c, r: 0.55, m: 0.35, k: "iron" });
const cloth = (c: number): Skin => ({ c, r: 0.95, k: "cloth" });
const stone = (c: number): Skin => ({ c, r: 0.88, k: "stone" });
const print = (uv: SignName, g = 0, r = 0.6): Skin => ({ c: 0xffffff, r, k: "print", g, uv });
const WARM = 0xffb469;
const OLD_WOOD = [0x6b5540, 0x7a6248, 0x5b4a3a, 0x867055] as const;

/** Collects pieces into one non-indexed geometry: position, normal, uv, colour, `sk` (rough, metal, glow, kind) and `lp` (the piece's own
 * place in metres, its long side first, which the wood's grain and the wear read). */
export class Kit {
  readonly pos: number[] = [];
  readonly nrm: number[] = [];
  readonly uv: number[] = [];
  readonly col: number[] = [];
  readonly sk: number[] = [];
  readonly lp: number[] = [];
  private stack: T.Matrix4[];
  private n = 0;
  readonly THREE: typeof T;
  constructor(THREE: typeof T) {
    this.THREE = THREE;
    this.stack = [new THREE.Matrix4()];
  }
  get m(): T.Matrix4 {
    return this.stack[this.stack.length - 1]!;
  }
  /** The next number of this kit's own run, 0 to 1. */
  h(): number {
    return lifeHash(this.n++, 77);
  }
  /** Runs f with everything it puts moved to p, turned by r (XYZ) and scaled. */
  in(p: V, r: V, f: () => void, s: number | V = 1): void {
    const T3 = this.THREE;
    const k = typeof s === "number" ? new T3.Vector3(s, s, s) : new T3.Vector3(...s);
    this.stack.push(this.m.clone().multiply(new T3.Matrix4().compose(new T3.Vector3(...p), new T3.Quaternion().setFromEuler(new T3.Euler(...r)), k)));
    f();
    this.stack.pop();
  }
  put(g: T.BufferGeometry, s: Skin, p: V = [0, 0, 0], r: V = [0, 0, 0], shade?: (v: T.Vector3) => number): void {
    const T3 = this.THREE;
    const q = g.index ? g.toNonIndexed() : g;
    const m = this.m.clone().multiply(new T3.Matrix4().compose(new T3.Vector3(...p), new T3.Quaternion().setFromEuler(new T3.Euler(...r)), new T3.Vector3(1, 1, 1)));
    const nm = new T3.Matrix3().getNormalMatrix(m);
    const [P, N, U] = [q.getAttribute("position"), q.getAttribute("normal"), q.getAttribute("uv")];
    q.computeBoundingBox();
    const b = q.boundingBox!;
    const size = [b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z];
    const long = size.indexOf(Math.max(...size));
    const c = new T3.Color(s.c);
    const jit = s.k === "print" ? 1 : 0.88 + 0.24 * this.h();
    const off = this.h() * 7;
    const [u0, v0, du, dv] = SIGN_UV[s.uv ?? "white"];
    const w = new T3.Vector3();
    for (let i = 0; i < P.count; i++) {
      w.fromBufferAttribute(P, i);
      const k = jit * (shade ? shade(w) : 1);
      const l = [w.x, w.y, w.z];
      this.lp.push(l[long]! + off, l[(long + 1) % 3]! + off, l[(long + 2) % 3]!);
      w.applyMatrix4(m);
      this.pos.push(w.x, w.y, w.z);
      w.fromBufferAttribute(N, i).applyMatrix3(nm).normalize();
      this.nrm.push(w.x, w.y, w.z);
      if (s.uv && U) this.uv.push(u0 + du * U.getX(i), v0 + dv * U.getY(i));
      else this.uv.push(u0 + du / 2, v0 + dv / 2);
      this.col.push(c.r * k, c.g * k, c.b * k);
      this.sk.push(s.r ?? 0.7, s.m ?? 0, s.g ?? 0, KIND[s.k ?? "paint"]);
    }
    if (q !== g) q.dispose();
    g.dispose();
  }
  /** A box with chamfered edges (44 triangles). Its middle at p. */
  box(size: V, p: V, s: Skin, r: V = [0, 0, 0], bevel = 0.008): void {
    this.put(chamfer(this.THREE, size, Math.min(bevel, Math.min(...size) * 0.3)), s, p, r);
  }
  cyl(r0: number, r1: number, h: number, p: V, s: Skin, r: V = [0, 0, 0], seg = 12): void {
    this.put(new this.THREE.CylinderGeometry(r1, r0, h, seg), s, p, r);
  }
  /** A turned shape from its outline [radius, height]. */
  turn(outline: [number, number][], p: V, s: Skin, seg = 16, shade?: (v: T.Vector3) => number): void {
    this.put(new this.THREE.LatheGeometry(outline.map((o) => new this.THREE.Vector2(...o)), seg), s, p, [0, 0, 0], shade);
  }
  /** A round bar along points. */
  bar(pts: V[], rad: number, s: Skin, seg = 6, smooth = true): void {
    const v = pts.map((p) => new this.THREE.Vector3(...p));
    if (smooth && v.length > 2) this.put(new this.THREE.TubeGeometry(new this.THREE.CatmullRomCurve3(v), (v.length - 1) * 5, rad, seg), s);
    else
      for (let i = 0; i + 1 < v.length; i++) {
        const d = v[i + 1]!.clone().sub(v[i]!);
        const g = new this.THREE.CylinderGeometry(rad, rad, d.length(), seg);
        g.applyQuaternion(new this.THREE.Quaternion().setFromUnitVectors(new this.THREE.Vector3(0, 1, 0), d.normalize()));
        const mid = v[i]!.clone().add(v[i + 1]!).multiplyScalar(0.5);
        this.put(g, s, [mid.x, mid.y, mid.z]);
      }
  }
  /** A flat picture, w by h, facing +z, its middle at p. */
  card(w: number, h: number, p: V, s: Skin, r: V = [0, 0, 0]): void {
    this.put(new this.THREE.PlaneGeometry(w, h), s, p, r);
  }
  /** One leaf: two faces folded on the midrib, its stalk at p, pointing along d; `up` is the side it shows. */
  leaf(p: V, d: V, up: V, len: number, wide: number, c: T.Color, k: number, rough = 0.6): void {
    const T3 = this.THREE;
    const D = new T3.Vector3(...d).normalize();
    const N = new T3.Vector3(...up);
    const S = new T3.Vector3().crossVectors(D, N).normalize();
    N.crossVectors(S, D).normalize();
    const a = new T3.Vector3(...p);
    const mid = a.clone().addScaledVector(D, len * 0.45);
    const tip = a.clone().addScaledVector(D, len).addScaledVector(N, -len * 0.18);
    const l = mid.clone().addScaledVector(S, -wide / 2).addScaledVector(N, wide * 0.18);
    const r = mid.clone().addScaledVector(S, wide / 2).addScaledVector(N, wide * 0.18);
    const nm = new T3.Matrix3().getNormalMatrix(this.m);
    const [u0, v0, du, dv] = SIGN_UV.white;
    for (const [q, side] of [[[a, r, tip], 1], [[a, tip, l], -1]] as const) {
      const n = N.clone().addScaledVector(S, -0.35 * side).applyMatrix3(nm).normalize();
      for (const v of q) {
        const w = v.clone().applyMatrix4(this.m);
        this.pos.push(w.x, w.y, w.z);
        this.nrm.push(n.x, n.y, n.z);
        this.uv.push(u0 + du / 2, v0 + dv / 2);
        this.col.push(c.r * k, c.g * k, c.b * k);
        this.sk.push(rough, 0, 0, KIND.leaf);
        this.lp.push(v.x, v.y, v.z);
      }
    }
  }
  geometry(): T.BufferGeometry {
    const T3 = this.THREE;
    const g = new T3.BufferGeometry();
    const set = (n: string, a: number[], k: number): void => void g.setAttribute(n, new T3.Float32BufferAttribute(a, k));
    set("position", this.pos, 3);
    set("normal", this.nrm, 3);
    set("uv", this.uv, 2);
    set("color", this.col, 3);
    set("sk", this.sk, 4);
    set("lp", this.lp, 3);
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  }
}

/** A box whose twelve edges and eight corners are cut by b. */
export function chamfer(THREE: typeof T, size: V, b: number): T.BufferGeometry {
  const [x, y, z] = [size[0] / 2, size[1] / 2, size[2] / 2];
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const h: V = [x, y, z];
  /** The corner (sx, sy, sz) as the face on axis a sees it: full out on a, cut in on the other two. */
  const c = (s: readonly number[], a: number): V => [0, 1, 2].map((i) => s[i]! * (h[i]! - (i === a ? 0 : b))) as V;
  const poly = (ps: V[], n: V, t?: [number, number][]): void => {
    const A = new THREE.Vector3(...ps[0]!);
    const f = new THREE.Vector3(...ps[1]!).sub(A).cross(new THREE.Vector3(...ps[2]!).sub(A));
    const idx = ps.map((_, i) => i);
    if (f.dot(new THREE.Vector3(...n)) < 0) idx.reverse();
    const nn = new THREE.Vector3(...n).normalize();
    for (let i = 1; i + 1 < idx.length; i++)
      for (const j of [idx[0]!, idx[i]!, idx[i + 1]!]) {
        pos.push(...ps[j]!);
        nor.push(nn.x, nn.y, nn.z);
        uv.push(...(t ? t[j]! : [0, 0]));
      }
  };
  const Q: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  for (let a = 0; a < 3; a++) {
    const [i, j] = [(a + 1) % 3, (a + 2) % 3];
    for (const s of [-1, 1]) {
      const n: V = [0, 0, 0];
      n[a] = s;
      const ps = Q.map(([p, q]) => {
        const v: V = [0, 0, 0];
        v[a] = s;
        v[i] = p;
        v[j] = q;
        return c(v, a);
      });
      // The front and back read their picture upright.
      poly(ps, n, a === 2 ? ps.map((p) => [(s * p[0]) / size[0] + 0.5, p[1] / size[1] + 0.5]) : undefined);
    }
    // The four edges along axis a.
    for (const [p, q] of Q) {
      const e = (sa: number, ax: number): V => {
        const v: V = [0, 0, 0];
        v[a] = sa;
        v[i] = p;
        v[j] = q;
        return c(v, ax);
      };
      const n: V = [0, 0, 0];
      n[i] = p;
      n[j] = q;
      const cut = (v: V): V => {
        const o = [...v] as V;
        o[a] = Math.sign(o[a]!) * (h[a]! - b);
        return o;
      };
      poly([cut(e(-1, i)), cut(e(1, i)), cut(e(1, j)), cut(e(-1, j))], n);
    }
  }
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) poly([c([sx, sy, sz], 0), c([sx, sy, sz], 1), c([sx, sy, sz], 2)], [sx, sy, sz]);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

// ---- plants ----

/** A bush: a dark heart and leaves over it, thinner and paler outside. */
function bush(k: Kit, mid: V, rad: V, n: number, c: number, len = 0.09, flower = 0): void {
  const T3 = k.THREE;
  // Only a big mass needs a heart: in a pot plant it showed as a ball.
  if (rad[0] > 0.6) k.put(new T3.IcosahedronGeometry(1, 1).scale(rad[0] * 0.42, rad[1] * 0.42, rad[2] * 0.42), { c: new T3.Color(c).multiplyScalar(0.14).getHex(), r: 1, k: "leaf" }, mid);
  const base = new T3.Color(c);
  const bloom = new T3.Color(flower || 0xffffff);
  for (let i = 0; i < n; i++) {
    const u = k.h() * Math.PI * 2;
    const y = 1 - 2 * ((i + 0.5) / n);
    const r = Math.sqrt(1 - y * y);
    const d: V = [r * Math.cos(u), y, r * Math.sin(u)];
    const s = 0.36 + 0.7 * Math.sqrt(k.h());
    const p: V = [mid[0] + d[0] * rad[0] * s, mid[1] + d[1] * rad[1] * s, mid[2] + d[2] * rad[2] * s];
    const dir: V = [d[0] + (k.h() - 0.5) * 1.4, d[1] * 0.6 + (k.h() - 0.35) * 0.9, d[2] + (k.h() - 0.5) * 1.4];
    const isBloom = flower !== 0 && i % 5 === 0 && y > -0.5;
    const tint = isBloom ? bloom : base.clone().offsetHSL((k.h() - 0.5) * 0.05, 0, (k.h() - 0.5) * 0.05);
    k.leaf(p, dir, [d[0] * 0.6, Math.abs(d[1]) + 0.5, d[2] * 0.6], len * (0.7 + 0.6 * k.h()) * (isBloom ? 0.7 : 1), len * (isBloom ? 0.8 : 0.5), tint, (0.22 + 0.95 * Math.max(0, s - 0.4) * 1.6) * (0.75 + 0.25 * y));
  }
}

/** Ivy on a wall (z 0), from the ground up: a thick carpet with a ragged top, its leaves lapping down like slates, and runners past it. */
function ivy(k: Kit, w: number, h: number, n: number): void {
  const T3 = k.THREE;
  const base = new T3.Color(0x2a3d1a);
  const seed = k.h() * 9;
  /** The carpet's top at x: tall in places, bare in others. */
  const top = (x: number): number => {
    const q = x / w;
    const lump = 0.7 + 0.2 * Math.sin(q * 5 + seed) + 0.07 * Math.sin(q * 19 + seed * 2.3) + 0.05 * Math.sin(q * 41 + seed);
    return h * Math.max(0.05, lump * (1 - Math.abs(2 * q) ** 1.6));
  };
  for (let i = 0; i < n; i++) {
    const x = (k.h() - 0.5) * w;
    const t = top(x);
    const q = k.h() ** 0.8;
    // One leaf in nine is on a runner, past the carpet's edge.
    const y = i % 9 ? t * q : t * (1 + 0.25 * k.h());
    const deep = k.h();
    const len = (0.07 + 0.075 * k.h()) * (1.15 - 0.35 * q);
    const tint = base.clone().offsetHSL((k.h() - 0.65) * 0.05, (k.h() - 0.5) * 0.1, (k.h() - 0.5) * 0.06);
    k.leaf([x, y + 0.02, 0.015 + 0.1 * deep * (1 - 0.6 * q)], [(k.h() - 0.5) * 1.3, -1, 0.3 + 0.3 * k.h()], [(k.h() - 0.5) * 0.7, 0.4, 1], len, len * 0.95, tint, 0.35 + 0.85 * deep, 0.42);
  }
  for (let i = 0; i < Math.round(w * 4); i++) {
    const x = (k.h() - 0.5) * w * 0.9;
    k.bar([[x, 0, 0.012], [x + 0.05, top(x) * 0.5, 0.012], [x + (k.h() - 0.5) * 0.3, top(x) * 1.2, 0.01]], 0.007, { c: 0x3a2f24, r: 0.95, k: "wood" }, 4);
  }
}

/** Weeds in a joint: a loose tuft of thin blades that bend, with a few flat leaves at its foot. */
function weed(k: Kit, size: number): void {
  const T3 = k.THREE;
  const base = new T3.Color(0x56642f);
  const n = 10 + Math.floor(k.h() * 14);
  for (let i = 0; i < n; i++) {
    const a = k.h() * Math.PI * 2;
    const flat = i % 4 === 0;
    const up = flat ? 0.3 : 1.2 + 2.4 * k.h();
    const o = (k.h() ** 0.7) * size * 0.5;
    const b = k.h() * 6.28;
    const len = size * (flat ? 0.55 : 0.5 + 0.8 * k.h());
    k.leaf([Math.cos(b) * o, 0, Math.sin(b) * o], [Math.cos(a), up, Math.sin(a)], [-Math.cos(a), 0.6, -Math.sin(a)], len, len * (flat ? 0.4 : 0.11), base.clone().offsetHSL((k.h() - 0.7) * 0.07, 0, (k.h() - 0.5) * 0.1), 0.7 + 0.4 * k.h(), 0.7);
  }
}

/** Wet leaves gathered on the ground: thickest in the middle of the drift. */
function drift(k: Kit, w: number, d: number, n: number): void {
  const T3 = k.THREE;
  const cols = [0x6b4522, 0x8a5a24, 0x4d341f, 0x9a7a35, 0x5a3a26].map((c) => new T3.Color(c));
  for (let i = 0; i < n; i++) {
    const x = (k.h() + k.h() - 1) * w * 0.5;
    const z = (k.h() + k.h() - 1) * d * 0.5;
    const a = k.h() * Math.PI * 2;
    const len = 0.05 + 0.05 * k.h();
    k.leaf([x, 0.006 + 0.014 * k.h(), z], [Math.cos(a), 0.12 * k.h(), Math.sin(a)], [(k.h() - 0.5) * 0.5, 1, (k.h() - 0.5) * 0.5], len, len * 0.62, cols[Math.floor(k.h() * cols.length)]!, 0.55 + 0.5 * k.h(), 0.35);
  }
}

// ---- things ----

function wheel(k: Kit, p: V, r: number, spokes: number, rim: Skin, tyre: Skin, fat: number): void {
  const T3 = k.THREE;
  k.in(p, [0, 0, 0], () => {
    k.put(new T3.TorusGeometry(r, fat, 6, 28), tyre);
    k.put(new T3.TorusGeometry(r - fat * 1.6, fat * 0.6, 5, 28), rim);
    for (let i = 0; i < spokes; i++) {
      const a = (i / spokes) * Math.PI * 2 + 0.2;
      k.bar([[0, 0, i % 2 ? 0.012 : -0.012], [Math.cos(a) * (r - fat), Math.sin(a) * (r - fat), 0]], Math.max(0.0035, fat * 0.3), rim, 4, false);
    }
    k.cyl(0.03, 0.03, 0.09, [0, 0, 0], rim, [Math.PI / 2, 0, 0], 8);
  });
}

/** A bicycle along x, leaning back to the wall behind it (-z). 1.7 long. */
function bicycle(k: Kit, c: number): void {
  const tyre: Skin = { c: 0x161616, r: 0.85 };
  const chrome: Skin = { c: 0x9a9a98, r: 0.32, m: 0.8, k: "iron" };
  const f = paint(c, 0.35);
  k.in([0, 0, 0.17], [-0.2, 0, 0], () => {
    wheel(k, [-0.52, 0.34, 0], 0.32, 14, chrome, tyre, 0.018);
    wheel(k, [0.52, 0.34, 0], 0.32, 14, chrome, tyre, 0.018);
    const [bb, seat, head, hb]: [V, V, V, V] = [[-0.08, 0.3, 0], [-0.22, 0.82, 0], [0.34, 0.82, 0], [0.37, 0.72, 0]];
    for (const [a, b] of [[bb, seat], [seat, head], [bb, hb], [[-0.52, 0.34, 0.04], bb], [[-0.52, 0.34, -0.04], bb], [[-0.52, 0.34, 0.03], [-0.2, 0.76, 0]], [[-0.52, 0.34, -0.03], [-0.2, 0.76, 0]]] as [V, V][]) k.bar([a, b], 0.014, f, 7, false);
    k.bar([hb, [0.42, 0.56, 0], [0.52, 0.34, 0.03]], 0.012, f, 6);
    k.bar([head, [0.31, 0.96, 0]], 0.012, chrome, 6, false);
    k.bar([[0.24, 0.94, 0.27], [0.36, 0.97, 0.2], [0.33, 0.97, 0], [0.36, 0.97, -0.2], [0.24, 0.94, -0.27]], 0.011, chrome, 6);
    for (const z of [-0.27, 0.27]) k.bar([[0.26, 0.945, z], [0.15, 0.925, z]], 0.017, { c: 0x2a1c14, r: 0.8 }, 6, false);
    k.bar([seat, [-0.25, 0.92, 0]], 0.012, chrome, 6, false);
    k.box([0.26, 0.05, 0.15], [-0.25, 0.94, 0], { c: 0x3a2416, r: 0.55 }, [0, 0, 0.05], 0.02);
    k.put(new k.THREE.TorusGeometry(0.09, 0.008, 5, 20), chrome, [-0.08, 0.3, 0.05]);
    k.bar([[-0.08, 0.3, 0.06], [0.02, 0.17, 0.08]], 0.009, chrome, 5, false);
    k.box([0.1, 0.02, 0.09], [0.02, 0.16, 0.12], tyre);
    // Mudguards, and a wicker basket on the bars.
    for (const x of [-0.52, 0.52]) k.put(new k.THREE.TorusGeometry(0.355, 0.012, 4, 14, Math.PI * 0.75), f, [x, 0.34, 0], [0, 0, 0.35]);
    k.turn([[0.001, 0.0], [0.11, 0.0], [0.15, 0.22], [0.16, 0.23], [0.14, 0.22], [0.1, 0.02]], [0.52, 0.72, 0], { c: 0x9a7a4c, r: 0.9, k: "wood" }, 12);
  });
}

/** A slatted crate, w by h by d; `fill`: what lies in it (a colour of round fruit), or nothing. */
function crate(k: Kit, w: number, h: number, d: number, tone: number, fill = 0): void {
  const s = wood(OLD_WOOD[tone % 4]!);
  const n = Math.max(2, Math.round(h / 0.11));
  for (let i = 0; i < n; i++) {
    const y = ((i + 0.5) / n) * h;
    const sh = (h / n) * 0.82;
    for (const z of [-1, 1]) k.box([w, sh, 0.014], [0, y, z * (d / 2 - 0.007)], s, [0, 0, (k.h() - 0.5) * 0.02], 0.003);
    for (const x of [-1, 1]) k.box([0.014, sh, d - 0.03], [x * (w / 2 - 0.007), y, 0], s, [0, 0, 0], 0.003);
  }
  for (const x of [-1, 1]) for (const z of [-1, 1]) k.box([0.035, h, 0.03], [x * (w / 2 - 0.03), h / 2, z * (d / 2 - 0.028)], s, [0, 0, 0], 0.004);
  k.box([w - 0.03, 0.015, d - 0.03], [0, fill ? h * 0.55 : 0.03, 0], { c: 0x1c1510, r: 1 });
  if (!fill) return;
  const r = 0.042;
  const [nx, nz] = [Math.floor((w - 0.06) / (r * 2)), Math.floor((d - 0.06) / (r * 2))];
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < nz; j++)
      k.put(new k.THREE.IcosahedronGeometry(r * (0.9 + 0.2 * k.h()), 1), { c: fill, r: 0.45 }, [(i - (nx - 1) / 2) * r * 2.05 + (k.h() - 0.5) * 0.02, h * 0.6 + r + 0.05 * k.h(), (j - (nz - 1) / 2) * r * 2.05 + (k.h() - 0.5) * 0.02]);
}

/** A cask with its hoops, 0.9 tall. */
function barrel(k: Kit, open: boolean): void {
  const stave: [number, number][] = [[0.24, 0], [0.285, 0.18], [0.31, 0.4], [0.31, 0.5], [0.285, 0.72], [0.24, 0.9]];
  // Staves: the outline is cut into 18 flats, each its own tone.
  k.turn([[0.001, 0.005], ...stave, [0.215, 0.9], [0.215, open ? 0.62 : 0.86], [0.001, open ? 0.62 : 0.86]], [0, 0, 0], wood(OLD_WOOD[0]), 18, (v) => 0.78 + 0.35 * lifeHash(Math.round(((Math.atan2(v.x, v.z) / Math.PI + 1) / 2) * 18), 5));
  for (const [y, r] of [[0.06, 0.258], [0.2, 0.292], [0.7, 0.292], [0.84, 0.258]] as const) k.turn([[r, y - 0.022], [r + 0.008, y - 0.022], [r + 0.008, y + 0.022], [r, y + 0.022]], [0, 0, 0], iron(0x4a3a30), 18);
}

/** A full sack, tied at the neck, sagging. */
function sack(k: Kit, c = 0x9a835c): void {
  const lean = (k.h() - 0.5) * 0.25;
  k.in([0, 0, 0], [lean, k.h() * 6, lean * 0.6], () => {
    k.turn([[0.001, 0], [0.2, 0.01], [0.26, 0.1], [0.25, 0.3], [0.2, 0.46], [0.11, 0.55], [0.05, 0.58], [0.075, 0.62], [0.11, 0.68], [0.06, 0.66], [0.001, 0.62]], [0, 0, 0], cloth(c), 14, (v) => 0.75 + 0.3 * Math.sin(Math.atan2(v.x, v.z) * 5 + v.y * 9) ** 2);
  }, [1, 0.95 + 0.1 * k.h(), 0.8]);
}

/** A turned pot with a plant in it. */
function pot(k: Kit, r: number, c: number, plant: number, flower: number, tall = 1): void {
  const h = r * 1.7;
  k.turn([[0.001, 0], [r * 0.7, 0], [r * 0.95, h * 0.82], [r * 1.08, h * 0.83], [r * 1.1, h], [r * 0.95, h], [r * 0.9, h * 0.85], [0.001, h * 0.85]], [0, 0, 0], stone(c), 16, (v) => 0.75 + 0.35 * Math.min(1, v.y / h));
  bush(k, [0, h + r * 0.9 * tall, 0], [r * 1.35, r * 1.2 * tall, r * 1.35], Math.round(330 * tall), plant, r * 0.42, flower);
}

/** A lead or timber trough of flowers, w wide. */
function trough(k: Kit, w: number, flower: number): void {
  k.box([w, 0.02, 0.2], [0, 0.03, 0], wood(0x4a3d30));
  for (const z of [-0.105, 0.105]) k.box([w, 0.2, 0.022], [0, 0.11, z], paint(0x3c4b40), [0, 0, 0], 0.005);
  for (const x of [-1, 1]) k.box([0.022, 0.2, 0.19], [(x * w) / 2, 0.11, 0], paint(0x3c4b40), [0, 0, 0], 0.005);
  const n = Math.max(2, Math.round(w / 0.28));
  for (let i = 0; i < n; i++) bush(k, [((i + 0.5) / n - 0.5) * w, 0.27 + 0.06 * k.h(), 0], [0.19, 0.15 + 0.06 * k.h(), 0.17], 130, 0x4a6230, 0.06, flower);
}

/** A bentwood chair, its seat at 0.45. */
function chair(k: Kit, c: number): void {
  const s = paint(c, 0.45);
  for (const [x, z] of [[-0.18, 0.18], [0.18, 0.18]] as const) k.bar([[x * 1.12, 0, z * 1.15], [x * 0.95, 0.44, z * 0.95]], 0.014, s, 6, false);
  for (const x of [-0.17, 0.17]) k.bar([[x * 1.15, 0, -0.22], [x, 0.44, -0.18], [x * 0.95, 0.84, -0.26]], 0.014, s, 6);
  k.bar([[-0.16, 0.82, -0.255], [-0.1, 0.92, -0.28], [0.1, 0.92, -0.28], [0.16, 0.82, -0.255]], 0.014, s, 6);
  for (const y of [0.6, 0.72]) k.box([0.31, 0.05, 0.012], [0, y, -0.225 - (y - 0.6) * 0.2], s, [-0.18, 0, 0], 0.004);
  k.turn([[0.001, 0.435], [0.2, 0.435], [0.21, 0.45], [0.2, 0.465], [0.001, 0.46]], [0, 0, 0], s, 16);
  k.put(new k.THREE.TorusGeometry(0.17, 0.008, 5, 18), s, [0, 0.2, 0], [Math.PI / 2, 0, 0]);
}

/** A round cafe table on a cast foot, a cup and a small vase on it. */
function table(k: Kit): void {
  k.turn([[0.001, 0.7], [0.33, 0.7], [0.34, 0.715], [0.33, 0.73], [0.001, 0.73]], [0, 0, 0], stone(0x6f675b), 24);
  k.turn([[0.001, 0.03], [0.03, 0.03], [0.022, 0.3], [0.035, 0.35], [0.022, 0.4], [0.03, 0.7], [0.001, 0.7]], [0, 0, 0], iron(), 10);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.4;
    k.bar([[0, 0.12, 0], [Math.cos(a) * 0.12, 0.09, Math.sin(a) * 0.12], [Math.cos(a) * 0.27, 0.015, Math.sin(a) * 0.27]], 0.016, iron(), 6);
  }
  k.turn([[0.001, 0.73], [0.06, 0.735], [0.065, 0.742], [0.025, 0.74], [0.035, 0.78], [0.032, 0.78], [0.001, 0.75]], [0.14, 0, 0.08], { c: 0xd8d2c4, r: 0.25 }, 12);
  k.turn([[0.001, 0.73], [0.025, 0.73], [0.03, 0.79], [0.018, 0.84], [0.022, 0.85]], [-0.06, 0, -0.05], { c: 0x3f5f66, r: 0.2 }, 10);
  bush(k, [-0.06, 0.92, -0.05], [0.06, 0.06, 0.06], 22, 0x56702f, 0.05, 0xc9503c);
}

/** A two-wheeled barrow with its handles down on its leg, sacks and a crate in it. Along x, 1.9 long. */
function handcart(k: Kit): void {
  const s = wood(0x6a5138);
  const g = paint(0x365447, 0.6);
  k.in([0, 0.5, 0], [0, 0, -0.1], () => {
    for (let i = 0; i < 6; i++) k.box([1.25, 0.022, 0.108], [0, 0, (i - 2.5) * 0.115], s, [0, 0, 0], 0.004);
    for (const z of [-0.36, 0.36]) {
      k.box([1.95, 0.06, 0.05], [0.28, -0.04, z], s);
      for (const y of [0.09, 0.21]) k.box([1.25, 0.1, 0.02], [0, y, z * 1.02], g, [0, 0, 0], 0.004);
      for (const x of [-0.55, 0, 0.55]) k.box([0.045, 0.32, 0.03], [x, 0.12, z * 1.08], s);
    }
    k.box([0.02, 0.24, 0.72], [-0.63, 0.14, 0], g);
    k.in([-0.32, 0.01, 0.08], [0, 0, 0], () => sack(k), 0.85);
    k.in([0.18, 0.01, -0.1], [0, 0.2, 0], () => crate(k, 0.5, 0.26, 0.36, 1, 0x8c3a22));
  });
  for (const z of [-0.46, 0.46]) wheel(k, [-0.1, 0.42, z], 0.4, 12, paint(0x6e2f26, 0.6), iron(0x3b3430), 0.02);
  k.bar([[-0.1, 0.42, -0.5], [-0.1, 0.42, 0.5]], 0.02, iron(), 6, false);
  for (const z of [-0.3, 0.3]) k.box([0.05, 0.42, 0.05], [0.66, 0.21, z], s);
}

/** An old iron mooring post: squat, worn, broad-headed; `chain`: a chain to the next one, that far along +x. */
function bollard(k: Kit, chain = 0): void {
  k.turn([[0.001, 0], [0.17, 0], [0.17, 0.045], [0.135, 0.06], [0.115, 0.1], [0.105, 0.36], [0.115, 0.42], [0.175, 0.47], [0.185, 0.5], [0.18, 0.535], [0.15, 0.56], [0.001, 0.575]], [0, 0, 0], iron(0x25292b), 16);
  if (!chain) return;
  const n = Math.round(chain / 0.075);
  for (let i = 0; i < n; i++) {
    const q = (i + 0.5) / n;
    const y = 0.38 - 0.28 * 4 * q * (1 - q) * 0.8;
    const dy = (-0.28 * 4 * (1 - 2 * q) * 0.8) / chain;
    k.put(new k.THREE.TorusGeometry(0.03, 0.009, 5, 8).scale(1.5, 1, 1), iron(0x3a302a), [q * chain, y, 0], [i % 2 ? Math.PI / 2 : 0.2, 0, Math.atan(dy)]);
  }
}

/** A folding board on the ground, its two faces chalked. */
function aboard(k: Kit, face: SignName): void {
  for (const s of [1, -1])
    k.in([0, 0, 0], [0, s > 0 ? 0 : Math.PI, 0], () =>
      k.in([0, 0.02, 0.24], [-0.24, 0, 0], () => {
        k.box([0.6, 0.92, 0.02], [0, 0.48, 0], { c: 0x171a19, r: 0.9 });
        k.card(0.52, 0.74, [0, 0.52, 0.012], print(face, 0, 0.9));
        for (const x of [-0.29, 0.29]) k.box([0.05, 1.0, 0.035], [x, 0.48, 0.003], wood(0x7a5636));
        for (const y of [0.1, 0.96]) k.box([0.6, 0.05, 0.035], [0, y, 0.003], wood(0x7a5636));
      }),
    );
}

/** A pillar box for the post, 1.5 tall. */
function postbox(k: Kit): void {
  const red = paint(0x9c1f1a, 0.38);
  k.turn([[0.001, 0], [0.26, 0], [0.26, 0.12], [0.235, 0.15], [0.225, 0.16], [0.225, 1.24], [0.25, 1.27], [0.29, 1.3], [0.29, 1.35], [0.25, 1.4], [0.14, 1.47], [0.001, 1.5]], [0, 0, 0], red, 24);
  k.turn([[0.262, 0], [0.266, 0], [0.266, 0.11], [0.262, 0.12]], [0, 0, 0], paint(0x15151a), 24);
  k.box([0.24, 0.06, 0.03], [0, 1.12, 0.222], { c: 0x0c0c0c, r: 0.9 });
  k.box([0.28, 0.025, 0.06], [0, 1.165, 0.225], red);
  k.box([0.3, 0.6, 0.02], [0, 0.62, 0.216], red, [0, 0, 0], 0.008);
  k.card(0.13, 0.17, [0, 0.98, 0.232], print("collection"));
  k.cyl(0.012, 0.012, 0.02, [0.11, 0.66, 0.232], { c: 0xa08a50, r: 0.4, m: 0.8 }, [Math.PI / 2, 0, 0], 8);
}

/** Iron railings along x, w long, spear-headed on a low stone. */
function railings(k: Kit, w: number): void {
  k.box([w, 0.12, 0.16], [0, 0.06, 0], stone(0x9d9484));
  for (const y of [0.24, 0.95]) k.box([w, 0.035, 0.012], [0, y, 0], iron(0x1f2322));
  const n = Math.round(w / 0.125);
  for (let i = 0; i < n; i++) {
    const x = ((i + 0.5) / n - 0.5) * w;
    k.bar([[x, 0.12, 0], [x, 1.04, 0]], 0.009, iron(0x1f2322), 5, false);
    k.cyl(0.018, 0.001, 0.08, [x, 1.08, 0], iron(0x1f2322), [0, 0, 0], 5);
  }
}

/** A street lamp on a column (h tall) or, with no column, a lantern on its wall bracket. Its glass glows. */
function lanternHead(k: Kit, y: number, z: number, g: number): void {
  k.in([0, y, z], [0, 0, 0], () => {
    const s = iron(0x1c201f);
    k.put(new k.THREE.CylinderGeometry(0.14, 0.09, 0.3, 4, 1, true), { c: WARM, r: 0.3, k: "print", g }, [0, 0.17, 0], [0, Math.PI / 4, 0]);
    k.put(new k.THREE.CylinderGeometry(0.03, 0.17, 0.12, 4), s, [0, 0.38, 0], [0, Math.PI / 4, 0]);
    k.put(new k.THREE.CylinderGeometry(0.1, 0.07, 0.03, 4), s, [0, 0.01, 0], [0, Math.PI / 4, 0]);
    k.cyl(0.012, 0.02, 0.07, [0, 0.47, 0], s, [0, 0, 0], 6);
    for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) k.bar([[a * 0.063, 0.02, b * 0.063], [a * 0.099, 0.32, b * 0.099]], 0.007, s, 4, false);
  });
}
function lampPost(k: Kit, h: number, g: number): void {
  k.turn([[0.001, 0], [0.15, 0], [0.15, 0.08], [0.11, 0.14], [0.1, 0.5], [0.075, 0.56], [0.06, 0.9], [0.075, 0.93], [0.05, 0.97], [0.035, h - 0.5], [0.06, h - 0.46], [0.035, h - 0.42], [0.03, h - 0.02], [0.001, h]], [0, 0, 0], iron(0x1c2422), 12);
  k.bar([[-0.22, h - 0.38, 0], [0.22, h - 0.38, 0]], 0.012, iron(0x1c2422), 6, false);
  lanternHead(k, h, 0, g);
}
function wallLamp(k: Kit, g: number): void {
  k.box([0.09, 0.26, 0.025], [0, 0, 0.012], iron(0x1c201f));
  k.bar([[0, -0.08, 0.02], [0, -0.12, 0.2], [0, 0.0, 0.36], [0, 0.02, 0.42]], 0.013, iron(0x1c201f), 6);
  k.bar([[0, 0.08, 0.02], [0, 0.05, 0.14], [0, 0.0, 0.3]], 0.009, iron(0x1c201f), 5);
  lanternHead(k, 0.02, 0.42, g);
}

/** A painted board that hangs from an iron bracket, out of the wall and square to it. */
function hangingSign(k: Kit, face: SignName, c: number): void {
  const s = iron(0x1d1f20);
  k.box([0.03, 0.42, 0.02], [0, 0.1, 0.01], s);
  k.bar([[0, 0.26, 0.01], [0, 0.26, 0.86]], 0.014, s, 6, false);
  k.bar([[0, 0.0, 0.02], [0, 0.03, 0.25], [0, 0.16, 0.42], [0, 0.25, 0.44]], 0.01, s, 5);
  k.put(new k.THREE.TorusGeometry(0.05, 0.008, 5, 14), s, [0, 0.19, 0.14], [0, Math.PI / 2, 0]);
  k.cyl(0.02, 0.001, 0.07, [0, 0.26, 0.89], s, [Math.PI / 2, 0, 0], 6);
  for (const z of [0.3, 0.7]) k.bar([[0, 0.26, z], [0, 0.16, z]], 0.006, s, 4, false);
  k.in([0, -0.12, 0.5], [0, Math.PI / 2, (k.h() - 0.5) * 0.08], () => {
    k.box([0.62, 0.56, 0.035], [0, 0, 0], paint(c), [0, 0, 0], 0.012);
    k.card(0.56, 0.5, [0, 0, 0.0195], print(face, 0, 0.5));
    k.card(0.56, 0.5, [0, 0, -0.0195], print(face, 0, 0.5), [0, Math.PI, 0]);
  });
}

/** A striped awning over a front w wide: its cloth runs down from the wall to a bar `out` in front, with a scalloped edge. */
function awning(k: Kit, w: number, out: number, c: number, c2: number): void {
  const T3 = k.THREE;
  const drop = out * 0.5;
  const n = Math.max(4, Math.round(w / 0.24)) | 1;
  const [a, b] = [cloth(c), cloth(c2)];
  const sag = (q: number, x: number): number => -0.07 * Math.sin(q * Math.PI) - 0.02 * Math.sin((x / w + 0.5) * Math.PI * 3) * q;
  for (let i = 0; i < n; i++) {
    const [x0, x1] = [(i / n - 0.5) * w, ((i + 1) / n - 0.5) * w];
    const g = new T3.BufferGeometry();
    const pos: number[] = [];
    const R = 5;
    const pt = (x: number, q: number): V => [x, -drop * q + sag(q, x), out * q];
    for (let r = 0; r < R; r++) {
      const [q0, q1] = [r / R, (r + 1) / R];
      pos.push(...pt(x0, q0), ...pt(x0, q1), ...pt(x1, q1), ...pt(x0, q0), ...pt(x1, q1), ...pt(x1, q0));
    }
    // The scallop: a half round below the bar.
    const S = 5;
    const ex = (j: number): number => x0 + ((x1 - x0) * j) / S;
    const ey = (x: number): number => pt(x, 1)[1];
    for (let j = 0; j < S; j++) {
      const lo = (q: number): number => -0.1 - 0.08 * Math.sin((q / S) * Math.PI);
      const [p, q] = [ex(j), ex(j + 1)];
      pos.push(p, ey(p), out, p, ey(p) + lo(j), out + 0.004, q, ey(q) + lo(j + 1), out + 0.004, p, ey(p), out, q, ey(q) + lo(j + 1), out + 0.004, q, ey(q), out);
    }
    g.setAttribute("position", new T3.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    k.put(g, i % 2 ? b : a);
  }
  k.bar([[-w / 2, -drop - 0.01, out - 0.01], [w / 2, -drop - 0.01, out - 0.01]], 0.014, iron(), 6, false);
  k.box([w + 0.06, 0.1, 0.1], [0, 0.03, 0.05], paint(0x2d2a26));
  for (const x of [-w / 2 + 0.04, w / 2 - 0.04]) k.bar([[x, -drop - 0.22, 0.03], [x, -drop - 0.02, out - 0.02]], 0.011, iron(), 5, false);
}

export type Shop = { fascia: SignName; window: SignName; c: number; lit: number; door: boolean };
/** A timber shopfront, w wide and 2.75 tall, 0.3 out of its wall: a panelled riser, a lit window with bars, a sill, a sloping name board
 * between brackets, a cornice with a lead flashing, and (if it has one) a half-glazed door in its own bay. */
function shopfront(k: Kit, w: number, s: Shop): void {
  const D = 0.26;
  const f = paint(s.c, 0.42);
  const dark = paint(new k.THREE.Color(s.c).multiplyScalar(0.72).getHex(), 0.5);
  const doorW = s.door ? 0.95 : 0;
  const x0 = -w / 2 + 0.17;
  const x1 = w / 2 - 0.17 - (s.door ? doorW + 0.1 : 0);
  const ww = x1 - x0;
  const xm = (x0 + x1) / 2;
  // Its body closes the wall behind it, set back from the frame.
  k.box([w - 0.02, 2.5, 0.05], [0, 1.27, 0.03], dark);
  for (const x of [-w / 2 + 0.085, w / 2 - 0.085, ...(s.door ? [x1 + 0.05] : [])]) {
    const narrow = s.door && Math.abs(x - x1 - 0.05) < 1e-6;
    k.box([narrow ? 0.1 : 0.17, 2.15, D], [x, 1.09, D / 2], f, [0, 0, 0], 0.012);
    if (narrow) continue;
    k.box([0.2, 0.22, D + 0.03], [x, 0.11, D / 2 + 0.01], dark, [0, 0, 0], 0.012);
    k.box([0.06, 1.55, 0.012], [x, 1.2, D + 0.004], dark, [0, 0, 0], 0.005);
    k.box([0.2, 0.07, D + 0.04], [x, 2.13, D / 2 + 0.015], f, [0, 0, 0], 0.012);
    // The bracket at the name board's end.
    k.box([0.15, 0.42, 0.13], [x, 2.36, D + 0.03], f, [0.12, 0, 0], 0.03);
  }
  // The riser and its panels.
  k.box([ww + 0.02, 0.6, 0.18], [xm, 0.3, 0.1], f, [0, 0, 0], 0.01);
  const panels = Math.max(1, Math.round(ww / 0.7));
  for (let i = 0; i < panels; i++) {
    const x = x0 + ((i + 0.5) / panels) * ww;
    k.box([ww / panels - 0.12, 0.38, 0.016], [x, 0.32, 0.193], dark, [0, 0, 0], 0.007);
  }
  k.box([ww + 0.06, 0.055, D + 0.05], [xm, 0.63, D / 2 + 0.02], f, [0, 0, 0], 0.014);
  // The lit window: its picture lies back behind the bars; the glass is its sheen.
  k.card(ww, 1.46, [xm, 1.39, 0.075], print(s.window, s.lit, 0.09));
  const bars = Math.max(2, Math.round(ww / 0.55));
  for (let i = 0; i <= bars; i++) k.box([0.035, 1.46, 0.045], [x0 + (i / bars) * ww, 1.39, D - 0.06], f, [0, 0, 0], 0.008);
  for (const y of [0.68, 1.72, 2.1]) k.box([ww, 0.04, 0.05], [xm, y, D - 0.06], f, [0, 0, 0], 0.008);
  if (s.door) {
    const xd = w / 2 - 0.17 - doorW / 2;
    k.box([doorW, 0.1, D + 0.12], [xd, 0.05, D / 2 + 0.05], stone(0xa59c8c), [0, 0, 0], 0.015);
    k.box([doorW - 0.08, 0.8, 0.045], [xd, 0.52, 0.1], dark, [0, 0, 0], 0.01);
    k.box([doorW - 0.32, 0.5, 0.012], [xd, 0.52, 0.128], f, [0, 0, 0], 0.008);
    k.card(doorW - 0.26, 1.02, [xd, 1.5, 0.1], print("doorGlass", s.lit * 0.9, 0.1));
    for (const x of [-1, 1]) k.box([0.12, 1.95, 0.05], [xd + x * (doorW / 2 - 0.1), 1.1, 0.105], dark, [0, 0, 0], 0.01);
    for (const y of [0.95, 2.05]) k.box([doorW - 0.1, 0.1, 0.05], [xd, y, 0.105], dark, [0, 0, 0], 0.01);
    k.cyl(0.02, 0.02, 0.05, [xd - doorW / 2 + 0.13, 1.02, 0.15], { c: 0xb0924e, r: 0.3, m: 0.9 }, [Math.PI / 2, 0, 0], 10);
  }
  // The name board, tipped toward the street, and the cornice over it.
  k.in([0, 2.36, D + 0.015], [0.12, 0, 0], () => {
    k.box([w - 0.3, 0.36, 0.035], [0, 0, 0], f, [0, 0, 0], 0.01);
    k.card(w - 0.36, 0.3, [0, 0, 0.019], print(s.fascia, 0, 0.45));
  });
  k.box([w + 0.06, 0.05, D + 0.08], [0, 2.56, D / 2 + 0.03], f, [0, 0, 0], 0.012);
  k.box([w + 0.12, 0.06, D + 0.16], [0, 2.61, D / 2 + 0.06], f, [0, 0, 0], 0.02);
  k.box([w + 0.1, 0.02, D + 0.14], [0, 2.655, D / 2 + 0.05], { c: 0x6d7175, r: 0.6, m: 0.2, k: "iron" }, [0.06, 0, 0], 0.005);
}

/** A narrow tender on the water: clinker sides, two thwarts, oars shipped. Along x, 2.4 long and 0.78 wide; the waterline is y 0. */
function rowboat(k: Kit): void {
  const T3 = k.THREE;
  const [L, W] = [2.4, 0.74];
  const half = (q: number): number => (W / 2) * (q < 0.45 ? 0.72 + 0.28 * Math.sin((q / 0.45) * Math.PI / 2) : Math.max(0.03, Math.cos(((q - 0.45) / 0.55) * Math.PI / 2) ** 0.62));
  const sheer = (q: number): number => 0.3 + 0.16 * (2 * q - 1) ** 2;
  const N = 16;
  const strip = (yf: (q: number) => number, y1: (q: number) => number, wf: number, w1: number, s: Skin): void => {
    for (const side of [-1, 1]) {
      // One skin with shared corners, so the plank bends smoothly.
      const pos: number[] = [];
      const idx: number[] = [];
      for (let i = 0; i <= N; i++) {
        const q = i / N;
        pos.push((q - 0.5) * L, yf(q), side * half(q) * wf, (q - 0.5) * L, y1(q), side * half(q) * w1);
        if (i < N) idx.push(i * 2, i * 2 + 2, i * 2 + 3, i * 2, i * 2 + 3, i * 2 + 1);
      }
      const g = new T3.BufferGeometry();
      g.setAttribute("position", new T3.Float32BufferAttribute(pos, 3));
      g.setIndex(side > 0 ? idx : idx.reverse());
      g.computeVertexNormals();
      k.put(g, s);
    }
  };
  const hull = paint(0x23424b, 0.6);
  const inner = wood(0x7d6344);
  const lap = 4;
  for (let i = 0; i < lap; i++) {
    const [y0, y1] = [(i / lap) * 1.0, ((i + 1) / lap) * 1.0];
    const y = (t: number) => (q: number): number => -0.12 + (sheer(q) + 0.12) * t;
    const wk = (t: number): number => 0.55 + 0.45 * Math.sqrt(t);
    strip(y(y0), y(y1), wk(y0) + 0.035, wk(y1), i === lap - 1 ? paint(0x9d9480, 0.6) : hull);
    strip(y(y0), y(y1), wk(y0) - 0.03, wk(y1) - 0.05, inner);
  }
  // The floor and the rail.
  strip((_q) => 0.02, (_q) => 0.02, 0, 0.62, wood(0x5e4a36));
  for (const side of [-1, 1]) k.bar(Array.from({ length: 11 }, (_, i): V => [(i / 10 - 0.5) * L, sheer(i / 10) + 0.01, side * half(i / 10) * 0.98]), 0.018, wood(0x8a6a44), 5);
  for (const x of [-0.55, 0.3]) k.box([0.2, 0.025, W * 0.86], [x, 0.24, 0], inner);
  // The stern board, cut to the hull's own section, with its painted name rail.
  const st = new T3.Shape();
  const sw = half(0);
  st.moveTo(-sw * 0.55, -0.12).lineTo(sw * 0.55, -0.12).quadraticCurveTo(sw * 0.98, 0.05, sw, sheer(0)).quadraticCurveTo(0, sheer(0) + 0.05, -sw, sheer(0)).quadraticCurveTo(-sw * 0.98, 0.05, -sw * 0.55, -0.12);
  k.put(new T3.ExtrudeGeometry(st, { depth: 0.03, bevelEnabled: false, curveSegments: 8 }), hull, [-L / 2 + 0.005, 0, 0], [0, Math.PI / 2, 0]);
  k.box([0.02, 0.05, sw * 1.9], [-L / 2 - 0.005, sheer(0) - 0.04, 0], paint(0x9d9480, 0.6));
  k.bar([[1.12, 0.42, 0], [1.05, 0.3, 0.2], [0.7, 0.42, 0.52]], 0.012, cloth(0xa39472), 5);
  for (const z of [-0.12, 0.1]) k.bar([[-0.95, 0.3, z], [1.0, 0.31, z * 0.5]], 0.017, wood(0x9a7d52), 6, false);
}

/** A timber shed, 1.8 by 1.4 and 2.1 tall, its felt roof falling to the front. */
function shed(k: Kit): void {
  const s = wood(0x5d5348);
  const n = 12;
  for (let i = 0; i < n; i++) k.box([1.8 / n - 0.008, 1.9, 0.022], [((i + 0.5) / n - 0.5) * 1.8, 0.95, 0.7], s, [0, 0, 0], 0.004);
  for (const x of [-0.9, 0.9]) for (let i = 0; i < 9; i++) k.box([0.022, 1.9 + (8 - i) * 0.035, 1.4 / 9 - 0.008], [x, 0.95 + (8 - i) * 0.0175, ((i + 0.5) / 9 - 0.5) * 1.4], s, [0, 0, 0], 0.004);
  k.box([2.0, 0.05, 1.62], [0, 2.07, 0], { c: 0x3a3c3b, r: 0.95, k: "stone" }, [0.2, 0, 0]);
  k.box([0.72, 1.7, 0.03], [0.3, 0.88, 0.725], paint(0x46604f, 0.7));
  for (const y of [0.4, 1.3]) k.box([0.7, 0.09, 0.02], [0.3, y, 0.75], s);
}

/** A small van, rounded: 3.6 long along x, 1.6 wide, 1.8 tall. */
function van(k: Kit, c: number): void {
  const T3 = k.THREE;
  const side = new T3.Shape();
  side.moveTo(-1.8, 0.3).lineTo(-1.8, 1.55).quadraticCurveTo(-1.78, 1.78, -1.5, 1.8).lineTo(0.55, 1.8).quadraticCurveTo(0.78, 1.78, 0.9, 1.6).lineTo(1.2, 1.08).quadraticCurveTo(1.72, 1.0, 1.8, 0.8).lineTo(1.82, 0.3).closePath();
  const g = new T3.ExtrudeGeometry(side, { depth: 1.44, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.06, bevelSegments: 2, curveSegments: 5 });
  k.put(g, { c, r: 0.3, k: "print" }, [0, 0, -0.72]);
  k.box([2.1, 0.02, 1.3], [-0.6, 1.875, 0], { c: 0xc9c1ab, r: 0.5, k: "print" }, [0, 0, 0], 0.008);
  for (const x of [-1.5, -0.6, 0.3]) k.bar([[x, 1.88, -0.7], [x, 1.98, -0.68], [x, 1.98, 0.68], [x, 1.88, 0.7]], 0.014, iron(), 5, false);
  for (const z of [-0.68, 0.68]) k.bar([[-1.6, 1.98, z], [0.4, 1.98, z]], 0.014, iron(), 5, false);
  k.in([-0.7, 1.99, 0.1], [Math.PI / 2, 0, Math.PI / 2], () => k.bar([[-0.17, -1.1, 0], [-0.17, 1.1, 0]], 0.02, wood(0x9a7d52), 5, false));
  k.in([-0.7, 1.99, 0.1], [Math.PI / 2, 0, Math.PI / 2], () => {
    k.bar([[0.17, -1.1, 0], [0.17, 1.1, 0]], 0.02, wood(0x9a7d52), 5, false);
    for (let y = -1; y < 1.1; y += 0.28) k.bar([[-0.17, y, 0], [0.17, y, 0]], 0.013, wood(0x9a7d52), 4, false);
  });
  const glass: Skin = { c: 0x10161a, r: 0.08 };
  for (const z of [-0.812, 0.812]) k.box([0.62, 0.44, 0.012], [0.52, 1.32, z], glass, [0, 0, 0], 0.005);
  k.box([0.012, 0.62, 1.3], [1.12, 1.33, 0], glass, [0, 0, 0.5], 0.005);
  for (const x of [-1.15, 1.15]) for (const z of [-0.74, 0.74]) {
    k.cyl(0.3, 0.3, 0.18, [x, 0.3, z], { c: 0x151515, r: 0.9 }, [Math.PI / 2, 0, 0], 18);
    k.cyl(0.17, 0.17, 0.19, [x, 0.3, z], { c: 0x8d8f8e, r: 0.4, m: 0.6 }, [Math.PI / 2, 0, 0], 12);
  }
  for (const x of [-1.88, 1.9]) k.box([0.08, 0.12, 1.5], [x, 0.42, 0], { c: 0x8d8f8e, r: 0.4, m: 0.6 });
}

/** A yard tree: a leaning trunk, a few limbs and masses of leaf. h tall. */
function tree(k: Kit, h: number, c: number, leaves = 1): void {
  const bark = wood(0x4a4036);
  k.bar([[0, 0, 0], [0.05 * h, h * 0.25, 0.02 * h], [0.02 * h, h * 0.55, 0]], 0.028 * h, bark, 7);
  const n = 7;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + k.h();
    const y = h * (0.55 + 0.3 * k.h());
    const r = h * (0.12 + 0.1 * k.h());
    const p: V = [Math.cos(a) * r, y, Math.sin(a) * r];
    k.bar([[0.03 * h, h * 0.42, 0], [p[0] * 0.5, (y + h * 0.42) / 2, p[2] * 0.5], p], 0.011 * h, bark, 5);
    bush(k, p, [h * 0.17, h * 0.14, h * 0.17], Math.round(230 * leaves), c, h * 0.034 * leaves ** -0.45);
  }
  bush(k, [0, h * 0.86, 0], [h * 0.18, h * 0.15, h * 0.18], Math.round(250 * leaves), c, h * 0.034 * leaves ** -0.45);
}

/** A line across a gap w wide (along x) from y 0 at both ends, sagging: bulbs (`lit`) or washing. */
function festoon(k: Kit, w: number, sag: number, lit: number): void {
  const at = (q: number): V => [(q - 0.5) * w, -sag * 4 * q * (1 - q), 0];
  k.bar(Array.from({ length: 13 }, (_, i) => at(i / 12)), 0.009, { c: 0x141414, r: 0.8 }, 4);
  const n = Math.round(w / 0.42);
  for (let i = 1; i < n; i++) {
    const p = at((i + (k.h() - 0.5) * 0.35) / n);
    const dead = k.h() < 0.12;
    k.cyl(0.018, 0.018, 0.05, [p[0], p[1] - 0.03, p[2]], { c: 0x161616, r: 0.7 }, [0, 0, 0], 6);
    k.put(new k.THREE.IcosahedronGeometry(0.042, 1), { c: dead ? 0x6a5a48 : WARM, r: 0.3, k: "print", g: dead ? 0 : lit * (0.75 + 0.4 * k.h()) }, [p[0], p[1] - 0.085, p[2]]);
  }
}
function washing(k: Kit, w: number): void {
  const at = (q: number): V => [(q - 0.5) * w, -0.5 * q * (1 - q), 0];
  k.bar(Array.from({ length: 9 }, (_, i) => at(i / 8)), 0.007, { c: 0x8f8a7c, r: 0.9 }, 4);
  const cols = [0xc9c4b6, 0x7f93a3, 0xb7a58c, 0x9a4a40, 0xd2ccbd, 0x55656a];
  let q = 0.1;
  let i = 0;
  while (q < 0.86) {
    const cw = (0.35 + 0.45 * k.h()) / w;
    const ch = 0.5 + 0.6 * k.h();
    const g = new k.THREE.PlaneGeometry(cw * w, ch, 6, 5);
    const p = g.getAttribute("position") as T.BufferAttribute;
    for (let v = 0; v < p.count; v++) p.setZ(v, (0.5 - p.getY(v) / ch) * (0.05 * Math.sin(p.getX(v) * 14 + i) + 0.06));
    g.computeVertexNormals();
    const m = at(q + cw / 2);
    k.put(g, cloth(cols[i++ % cols.length]!), [m[0], m[1] - ch / 2, 0]);
    q += cw + 0.02 + 0.05 * k.h();
  }
}

/** What a piece of the plan is. */
export type LifeKind =
  | "shop" | "awning" | "sign" | "bicycle" | "crate" | "fruit" | "crates" | "barrel" | "sack" | "pot" | "trough" | "chair" | "chairs" | "table" | "cart" | "bollard" | "aboard"
  | "postbox" | "railings" | "lamp" | "wallLamp" | "boat" | "shed" | "butt" | "van" | "tree" | "festoon" | "washing" | "ivy" | "weed" | "drift" | "poster" | "ring" | "ladder" | "lifebuoy"
  | "bucket" | "broom" | "bottles" | "basket" | "cable" | "cover" | "grate" | "handrail" | "meter" | "mat" | "plank" | "bush" | "rope";
/** The parts a piece needs beyond its kind: a width or length, a height, a colour, a sign, a shop. */
export type LifeArgs = { w?: number; h?: number; c?: number; c2?: number; sign?: SignName; shop?: Shop; n?: number; g?: number };

/** Puts one piece at the kit's place, in metres. */
export function draw(k: Kit, kind: LifeKind, a: LifeArgs): void {
  const w = a.w ?? 1;
  const h = a.h ?? 1;
  const c = a.c ?? 0x6b5540;
  switch (kind) {
    case "shop": return shopfront(k, w, a.shop!);
    case "awning": return awning(k, w, h, c, a.c2 ?? 0xcfc6b2);
    case "sign": return hangingSign(k, a.sign!, c);
    case "bicycle": return bicycle(k, c);
    case "crate": return crate(k, w, h, w * 0.72, a.n ?? 0);
    case "fruit": return crate(k, w, h, w * 0.72, a.n ?? 0, c);
    case "crates": {
      // A stack someone made in a hurry: each a little off the one below.
      let y = 0;
      for (let i = 0; i < (a.n ?? 3); i++) {
        const hh = 0.26 + 0.05 * k.h();
        k.in([(k.h() - 0.5) * 0.07, y, (k.h() - 0.5) * 0.05], [0, (k.h() - 0.5) * 0.35, 0], () => crate(k, 0.52, hh, 0.38, Math.floor(k.h() * 4)));
        y += hh + 0.004;
      }
      return;
    }
    case "barrel": return barrel(k, (a.n ?? 0) > 0);
    case "sack": return sack(k, c);
    case "pot": return pot(k, w, a.c2 ?? 0x9a5a3c, c, a.n ?? 0, h);
    case "trough": return trough(k, w, c);
    case "chair": return chair(k, c);
    case "chairs":
      for (let i = 0; i < 4; i++) k.in([0, i * 0.09, i * 0.035], [0, (k.h() - 0.5) * 0.1, 0], () => chair(k, c));
      return;
    case "table": return table(k);
    case "cart": return handcart(k);
    case "bollard": return bollard(k, a.w ?? 0);
    case "aboard": return aboard(k, a.sign!);
    case "postbox": return postbox(k);
    case "railings": return railings(k, w);
    case "lamp": return lampPost(k, h, a.g ?? 0);
    case "wallLamp": return wallLamp(k, a.g ?? 0);
    case "boat": return rowboat(k);
    case "shed": return shed(k);
    case "butt": {
      k.turn([[0.001, 0.14], [0.26, 0.14], [0.3, 0.6], [0.28, 1.05], [0.3, 1.07], [0.3, 1.11], [0.001, 1.14]], [0, 0, 0], paint(0x35463c, 0.6), 16);
      for (const y of [0.35, 0.85]) k.put(new k.THREE.TorusGeometry(0.292, 0.008, 4, 18), iron(), [0, y, 0], [Math.PI / 2, 0, 0]);
      for (const x of [-0.18, 0.18]) k.box([0.16, 0.14, 0.42], [x, 0.07, 0], stone(0x8a4d3a));
      return;
    }
    case "van": return van(k, c);
    case "tree": return tree(k, h, c, a.g ?? 1);
    case "festoon": return festoon(k, w, h, a.g ?? 0);
    case "washing": return washing(k, w);
    case "ivy": return ivy(k, w, h, a.n ?? 200);
    case "weed": return weed(k, h);
    case "drift": return drift(k, w, h, a.n ?? 30);
    case "poster": {
      // Pasted paper, one corner lifting.
      const g = new k.THREE.PlaneGeometry(w, h, 4, 4);
      const p = g.getAttribute("position") as T.BufferAttribute;
      for (let i = 0; i < p.count; i++) p.setZ(i, 0.006 + 0.05 * Math.max(0, p.getX(i) / w + p.getY(i) / h - 0.55));
      g.computeVertexNormals();
      return k.put(g, print(a.sign!, 0, 0.85), [0, 0, 0], [0, 0, (k.h() - 0.5) * 0.06]);
    }
    case "ring":
      k.box([0.1, 0.1, 0.02], [0, 0, 0.01], iron(0x4a352a));
      k.put(new k.THREE.TorusGeometry(0.075, 0.011, 6, 18), iron(0x4a352a), [0, -0.07, 0.03], [0.25, 0, 0]);
      return;
    case "ladder":
      // Iron rungs down the channel's side and two hoops over the kerb.
      for (const x of [-0.19, 0.19]) k.bar([[x, -0.75, 0.05], [x, 0.0, 0.05], [x, 0.42, 0.02], [x, 0.5, -0.12], [x, 0.36, -0.24], [x, 0, -0.26]], 0.016, iron(0x54402f), 6);
      for (let y = -0.6; y < 0.05; y += 0.24) k.bar([[-0.19, y, 0.05], [0.19, y, 0.05]], 0.013, iron(0x54402f), 5, false);
      return;
    case "lifebuoy":
      k.box([0.75, 0.85, 0.02], [0, 0, 0.012], paint(0xd8d2c0, 0.6));
      for (let i = 0; i < 8; i++) k.put(new k.THREE.TorusGeometry(0.27, 0.06, 8, 5, Math.PI / 4), paint(i % 2 ? 0xd9d2c4 : 0xb5391f, 0.55), [0, 0, 0.08], [0, 0, (i * Math.PI) / 4]);
      k.put(new k.THREE.TorusGeometry(0.335, 0.01, 4, 24), cloth(0xb8ad94), [0, 0, 0.1]);
      return;
    case "bucket":
      k.turn([[0.001, 0.01], [0.1, 0], [0.145, 0.27], [0.152, 0.275], [0.14, 0.27], [0.1, 0.04], [0.001, 0.04]], [0, 0, 0], { c: 0x8a9092, r: 0.45, m: 0.6, k: "iron" }, 14);
      k.bar([[-0.145, 0.26, 0], [-0.1, 0.2, 0.1], [0, 0.17, 0.14], [0.1, 0.2, 0.1], [0.145, 0.26, 0]], 0.005, iron(0x555555), 4);
      return;
    case "broom":
      k.in([0, 0, 0.3], [-0.2, 0, 0.05], () => {
        k.bar([[0, 0.12, 0], [0, 1.45, 0]], 0.013, wood(0x9a7d52), 6, false);
        k.box([0.34, 0.05, 0.06], [0, 0.13, 0], wood(0x7a5a38));
        k.box([0.33, 0.12, 0.05], [0, 0.05, 0], { c: 0x7a5a30, r: 1, k: "cloth" }, [0, 0, 0], 0.004);
      });
      return;
    case "bottles":
      crate(k, 0.36, 0.16, 0.27, 2);
      for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) k.turn([[0.001, 0.03], [0.034, 0.03], [0.036, 0.18], [0.018, 0.24], [0.019, 0.28], [0.001, 0.28]], [(i - 1.5) * 0.08, 0, (j - 1) * 0.08], (i + j) % 4 ? { c: 0xd9d8d0, r: 0.15 } : { c: 0x2c4a34, r: 0.15 }, 8);
      return;
    case "basket":
      k.turn([[0.001, 0.01], [0.17, 0], [0.23, 0.24], [0.245, 0.26], [0.22, 0.25], [0.17, 0.16], [0.001, 0.16]], [0, 0, 0], wood(0x9a7848), 14, (v) => 0.75 + 0.35 * (Math.abs(Math.sin(v.y * 90)) > 0.5 ? 1 : 0.4));
      for (let i = 0; i < 9; i++) k.put(new k.THREE.IcosahedronGeometry(0.055, 1).scale(1.7, 0.9, 1), { c: 0xb27a3c, r: 0.75, k: "stone" }, [(k.h() - 0.5) * 0.24, 0.2 + 0.06 * k.h(), (k.h() - 0.5) * 0.24], [0, k.h() * 3, 0.3]);
      return;
    case "cable": {
      // Clipped along a wall, sagging a little between its clips.
      const n = Math.round(w / 0.5);
      const pts: V[] = [];
      for (let i = 0; i <= n; i++) {
        pts.push([(i / n - 0.5) * w, 0, 0.025]);
        if (i < n) pts.push([((i + 0.5) / n - 0.5) * w, -0.015 - 0.03 * k.h(), 0.028]);
      }
      return k.bar(pts, 0.009, { c: 0x17181a, r: 0.7 }, 4, false);
    }
    case "cover":
      k.turn([[0.001, 0.008], [0.29, 0.008], [0.3, 0.004], [0.36, 0.004], [0.37, -0.01]], [0, 0, 0], iron(0x3c3936), 24);
      return k.put(new k.THREE.CircleGeometry(0.29, 24), print("manhole", 0, 0.5), [0, 0.0095, 0], [-Math.PI / 2, 0, 0]);
    case "grate":
      k.box([0.44, 0.02, 0.34], [0, 0, 0], iron(0x3c3936));
      return k.card(0.38, 0.28, [0, 0.0115, 0], print("grate", 0, 0.5), [-Math.PI / 2, 0, 0]);
    case "handrail":
      for (const z of [0.1, 0.55]) k.bar([[0, 0, z], [0, 0.95, z]], 0.018, iron(), 7, false);
      return k.bar([[0, 1.05, 0.0], [0, 1.03, 0.1], [0, 0.96, 0.55], [0, 0.93, 0.64], [0, 0.86, 0.66]], 0.02, iron(), 7);
    case "meter":
      k.box([0.36, 0.46, 0.14], [0, 0, 0.07], paint(0x9a978a, 0.55), [0, 0, 0], 0.015);
      k.box([0.3, 0.4, 0.012], [0, 0, 0.145], paint(0x8b887c, 0.55));
      return k.bar([[0.1, -0.23, 0.05], [0.1, -0.9, 0.04]], 0.013, iron(0x6d675c), 5, false);
    case "mat":
      return k.box([0.62, 0.02, 0.36], [0, 0.01, 0.22], { c: 0x4a3826, r: 1, k: "cloth" }, [0, (k.h() - 0.5) * 0.12, 0]);
    case "plank":
      for (let i = 0; i < 4; i++) k.in([(i - 1.5) * 0.14, 0, 0.3 + 0.05 * i], [-0.17 - 0.01 * i, 0, (k.h() - 0.5) * 0.12], () => {
        const long = 1.5 + 0.5 * k.h();
        k.box([0.13, long, 0.025], [0, long / 2, 0], wood(OLD_WOOD[i]!));
      });
      return;
    case "rope":
      for (let i = 0; i < 4; i++) k.put(new k.THREE.TorusGeometry(0.2 - 0.012 * i, 0.022, 6, 22), cloth(0xa08f6a), [(k.h() - 0.5) * 0.03, 0.022 + i * 0.038, (k.h() - 0.5) * 0.03], [Math.PI / 2 + (k.h() - 0.5) * 0.08, 0, 0]);
      return k.bar([[0.18, 0.03, 0], [0.3, 0.018, 0.12], [0.42, 0.018, 0.05], [0.55, 0.018, 0.2]], 0.02, cloth(0xa08f6a), 6);
    case "bush":
      for (let i = 0; i < 4; i++) k.bar([[(k.h() - 0.5) * 0.15, 0, (k.h() - 0.5) * 0.15], [(k.h() - 0.5) * w * 0.5, h * 0.6, (k.h() - 0.5) * w * 0.4]], 0.014, wood(0x4a4036), 5, false);
      return bush(k, [0, h * 0.62, 0], [w * 0.5, h * 0.55, w * 0.42], (a.n ?? 160) * 2, c, 0.075);
  }
}
