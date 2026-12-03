// Small shape makers shared by the town and the coast. Every number is by eye.
import type * as T from "three";

type V = [number, number, number];
export type Part = { geo: T.BufferGeometry; slot: number };
/** Joins parts into one geometry with a group per slot, so one instanced draw holds a whole house. */
export function join(THREE: typeof T, parts: Part[], slots: number): T.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const out = new THREE.BufferGeometry();
  for (let k = 0; k < slots; k++) {
    const start = pos.length / 3;
    for (const p of parts.filter((q) => q.slot === k)) {
      const g = p.geo.index ? p.geo.toNonIndexed() : p.geo;
      if (!g.getAttribute("normal")) g.computeVertexNormals();
      pos.push(...g.getAttribute("position").array);
      nor.push(...g.getAttribute("normal").array);
      const u = g.getAttribute("uv");
      uv.push(...(u ? u.array : new Float32Array((g.getAttribute("position").count) * 2)));
    }
    out.addGroup(start, pos.length / 3 - start, k);
  }
  out.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  return out;
}
export const at = (THREE: typeof T, g: T.BufferGeometry, p: V, r: V = [0, 0, 0]): T.BufferGeometry =>
  g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), new THREE.Vector3(1, 1, 1)));

/** A pitched roof, ridge along z, over walls `half` either side of x 0, rising `rise`: two slates boards and the two gable ends. */
export function gable(THREE: typeof T, half: number, rise: number, depth: number, over: number, thick: number): { slate: T.BufferGeometry[]; wall: T.BufferGeometry[] } {
  const a = Math.atan2(rise, half);
  const run = half + over;
  const len = run / Math.cos(a);
  const slate = [-1, 1].map((side) => {
    const g = new THREE.BoxGeometry(len, thick, depth + 2 * over);
    // The board's top face holds the line from the ridge to the wall's top edge.
    const mid = new THREE.Vector3((side * run) / 2, rise - (run / 2) * Math.tan(a), 0);
    const up = new THREE.Vector3(side * Math.sin(a), Math.cos(a), 0).multiplyScalar(thick / 2);
    return at(THREE, g, [mid.x + up.x, mid.y + up.y, 0], [0, 0, -side * a]);
  });
  const tri = new THREE.Shape([new THREE.Vector2(-half, 0), new THREE.Vector2(half, 0), new THREE.Vector2(0, rise)]);
  const end = at(THREE, new THREE.ExtrudeGeometry(tri, { depth, bevelEnabled: false }), [0, 0, -depth / 2]);
  return { slate, wall: [end] };
}

export function chimney(THREE: typeof T, size: V, base: V): { wall: T.BufferGeometry[]; clay: T.BufferGeometry[] } {
  const [w, h, d] = size;
  const stack = at(THREE, new THREE.BoxGeometry(w, h, d), [base[0], base[1] + h / 2, base[2]]);
  const cap = at(THREE, new THREE.BoxGeometry(w * 1.15, h * 0.06, d * 1.15), [base[0], base[1] + h, base[2]]);
  const pot = (dz: number): T.BufferGeometry =>
    at(THREE, new THREE.CylinderGeometry(w * 0.16, w * 0.2, h * 0.22, 14), [base[0], base[1] + h * 1.12, base[2] + dz * d]);
  return { wall: [stack, cap], clay: [pot(-0.22), pot(0.22)] };
}

