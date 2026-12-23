// The night's street lamps of `?look=real`: the light they throw, as one map seen from above. The lamps' places are the street life's
// (lifeplan.ts `lamps`), so a post, its pool on the ground and its glow in the mist are always one lamp. Every number is by eye.
//
// For each point of the ground plan the map holds the way to the lamp that lights it most, the share of it that gets there past the
// houses, and the light of every lamp in sight. The walls, the ground and the mist read it (look.ts, lens.ts), so the town has a hundred
// lamps for the price of one picture and no three.js light.
import type * as T from "three";
import type { LifePlan } from "./lifeplan.js";
import { inBox } from "./townplan.js";

/** The map's place on the ground and its size, and how far a lamp's light goes. */
export const FIELD = { x0: -14, x1: 14, z0: -62, z1: -4, w: 256, h: 512, reach: 2.6 } as const;
/** A lamp's height over the town's origin where the ground is flat; it stands as much higher as the hill does (LAMP_GLSL). */
export const LAMP_Y = -8.95 + 0.78;
/** `lmY(p)`: the hill over the flat at a place (oldtown.ts hillAt, the same sum), so what a lamp lights is measured from its own height. */
export const LAMP_GLSL = `float lmY(vec2 p){float n=1.-smoothstep(-36.,-24.,p.y);float s=3.2*smoothstep(-.3,8.8,p.x)*(1.-n)+3.2*smoothstep(3.,12.,p.x)*n+3.2*smoothstep(6.4,13.5,-p.x)+1.6*smoothstep(14.,28.,abs(p.x));
  return min(s+(2.7*smoothstep(-19.,-9.,p.y)+2.8*smoothstep(42.,64.,-p.y))*max(1.-s/5.5,0.),5.4);}`;

type Light = { field: Float32Array<ArrayBuffer>; way: Float32Array<ArrayBuffer> };
/** Walks every lamp's light over the ground: `field` the sum of all in sight, `way` the best one's [dx, dz, share]. */
function lightOf(plan: Pick<LifePlan, "lamps" | "feet">): Light {
  const { x0, x1, z0, z1, w, h, reach } = FIELD;
  const field = new Float32Array(w * h);
  const way = new Float32Array(w * h * 3);
  const best = new Float32Array(w * h);
  for (const l of plan.lamps) {
    const [lx, , lz] = l.at;
    const near = plan.feet.filter((f) => Math.hypot(f.x - lx, f.z - lz) < Math.hypot(f.hx, f.hz) + reach).map((f) => ({ f, o: inBox(f, lx, lz) }));
    const i0 = Math.max(0, Math.floor(((lx - reach - x0) / (x1 - x0)) * w));
    const i1 = Math.min(w - 1, Math.ceil(((lx + reach - x0) / (x1 - x0)) * w));
    const j0 = Math.max(0, Math.floor(((lz - reach - z0) / (z1 - z0)) * h));
    const j1 = Math.min(h - 1, Math.ceil(((lz + reach - z0) / (z1 - z0)) * h));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const x = x0 + ((i + 0.5) / w) * (x1 - x0);
        const z = z0 + ((j + 0.5) / h) * (z1 - z0);
        const [dx, dz] = [x - lx, z - lz];
        const r2 = dx * dx + dz * dz;
        if (r2 >= reach * reach) continue;
        // The ray from the lamp to here against each house's foot (drawn in by a hair, so a wall's own face stays lit).
        const hit = near.some(({ f, o }) => {
          const p = inBox(f, x, z);
          let a = 0;
          let b = 1;
          for (const k of [0, 1] as const) {
            const e = (k ? f.hz : f.hx) - 0.06;
            const v = p[k] - o[k];
            if (Math.abs(v) < 1e-6) {
              if (Math.abs(o[k]) > e) return false;
              continue;
            }
            const [s, t] = [(-e - o[k]) / v, (e - o[k]) / v];
            a = Math.max(a, Math.min(s, t));
            b = Math.min(b, Math.max(s, t));
          }
          return a < b;
        });
        if (hit) continue;
        const edge = (1 - r2 / (reach * reach)) ** 2;
        const v = (l.k * edge) / (r2 + 0.22);
        const q = j * w + i;
        field[q]! += v;
        if (v > best[q]!) {
          best[q] = v;
          way.set([-dx, -dz, l.k * edge], q * 3);
        }
      }
  }
  return { field, way };
}
/** How much lamplight reaches each place in the streets, at the lamps' height: the sum over the lamps in sight (no house between). */
export const lampField = (plan: Pick<LifePlan, "lamps" | "feet">): Float32Array<ArrayBuffer> => lightOf(plan).field;

export type LampLight = { map: T.DataTexture; rect: T.Vector4 };
/** The map: red and green the way to the lamp (units, x and z), blue the share of it that reaches here, alpha the light of all. */
export function lampMap(THREE: typeof T, plan: Pick<LifePlan, "lamps" | "feet">): LampLight {
  const { x0, x1, z0, z1, w, h } = FIELD;
  const { field, way } = lightOf(plan);
  const hf = THREE.DataUtils.toHalfFloat;
  const px = new Uint16Array(w * h * 4);
  for (let q = 0; q < w * h; q++) px.set([hf(way[q * 3]!), hf(way[q * 3 + 1]!), hf(way[q * 3 + 2]!), hf(field[q]! * 0.2)], q * 4);
  const map = new THREE.DataTexture(px, w, h, THREE.RGBAFormat, THREE.HalfFloatType);
  map.minFilter = map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return { map, rect: new THREE.Vector4(x0, z0, 1 / (x1 - x0), 1 / (z1 - z0)) };
}
