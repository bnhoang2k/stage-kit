import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { LANDING_ROOF, laneFaces, townLayout } from "../../bars/02-letter/scene/houses.ts";
import { buildLife } from "../../bars/02-letter/scene/life.ts";
import { lampMap } from "../../bars/02-letter/scene/night.ts";
import { GROUND, UPM, lifePlan, type LifeAt } from "../../bars/02-letter/scene/lifeplan.ts";
import { SIGN_UV } from "../../bars/02-letter/scene/lifesigns.ts";
import { END_Z, LANE_PLAN, LANE_X, OUTLET, WATER_Y } from "../../bars/02-letter/scene/route.ts";
import { Set3 } from "../../bars/02-letter/scene/set.ts";
import { pose } from "../../bars/02-letter/scene/take.ts";

// The street's life (?look=real). Placed by a hash (never Math.random), clear of the letter and the camera all the way down their road,
// thick on both sides of the lane, each thing on the ground or on something, within its triangle budget.

const houses = townLayout(LANDING_ROOF, OUTLET[2], true).houses;
const plan = lifePlan(THREE, houses);

/** Every triangle of one piece, in the town. */
function triangles(i: LifeAt): THREE.Triangle[] {
  const p = buildLife(THREE, [i]).getAttribute("position");
  const out: THREE.Triangle[] = [];
  const v = (k: number): THREE.Vector3 => new THREE.Vector3().fromBufferAttribute(p, k);
  for (let k = 0; k < p.count; k += 3) out.push(new THREE.Triangle(v(k), v(k + 1), v(k + 2)));
  return out;
}
const boxOf = (i: LifeAt): THREE.Box3 => buildLife(THREE, [i]).boundingBox!.clone();

/** The letter's corners and spine, and the camera, along the road as the take poses them. */
function road(): { t: number; letter: THREE.Vector3[]; eye: THREE.Vector3 }[] {
  const s = new Set3(THREE, 0, [0xffffff, 0, 1]);
  s.real = true;
  const out = [];
  for (let t = 4.6; t <= 22.3; t += 0.05) {
    pose(s, t);
    const g = s.letter.group;
    g.updateMatrixWorld(true);
    // The open sheet's own corners (0.647 along the spine, 0.5 across): wider than any fold of it.
    const letter = [[0, -0.647], [0, 0.647], [0, 0], [-0.5, 0.647], [0.5, 0.647], [-0.5, -0.647], [0.5, -0.647]].map(([x, z]) => new THREE.Vector3(x, 0, z).applyMatrix4(g.matrixWorld));
    out.push({ t, letter, eye: s.camera.position.clone() });
  }
  return out;
}

describe("the street's life", () => {
  it("is a pure function of the town: the same plan and shapes twice; its sources use no clock and no Math.random", () => {
    expect(JSON.stringify(lifePlan(THREE, houses))).toBe(JSON.stringify(plan));
    const some = plan.items.slice(0, 40);
    expect(buildLife(THREE, some).getAttribute("position").array).toEqual(buildLife(THREE, some).getAttribute("position").array);
    for (const f of ["life", "lifeplan", "lifekit", "lifesigns"]) {
      const code = readFileSync(join(import.meta.dirname, "../../bars/02-letter/scene", f + ".ts"), "utf8").replace(/\/\/.*$|\/\*[\s\S]*?\*\//gm, "");
      expect(code, f).not.toMatch(/Math\.random|Date\b|performance\.|requestAnimationFrame|setTimeout|setInterval/);
    }
  });

  it("nothing comes within 0.06 (27 cm) of the letter or 0.09 (over the near plane's 0.05) of the camera, every 0.05 s from the window to the culvert", () => {
    const steps = road();
    const near = new THREE.Vector3();
    for (const i of plan.items) {
      const b = boxOf(i);
      const close = steps.filter((s) => b.distanceToPoint(s.eye) < 0.09 || s.letter.some((p) => b.distanceToPoint(p) < 0.06));
      if (!close.length) continue;
      const ts = triangles(i);
      for (const s of close) {
        const d = (p: THREE.Vector3): number => Math.min(...ts.map((q) => q.closestPointToPoint(p, near).distanceTo(p)));
        expect(d(s.eye), `${i.kind} at ${i.at} and the camera at ${s.t.toFixed(2)}`).toBeGreaterThan(0.09);
        for (const p of s.letter) expect(d(p), `${i.kind} at ${i.at} and the letter at ${s.t.toFixed(2)}`).toBeGreaterThan(0.06);
      }
    }
  });

  it("nothing but the tender and the wall's irons stands over the water, and the tender keeps to the setts' side of the letter's way", () => {
    for (const i of plan.items) {
      if (["boat", "ladder", "ring", "festoon", "drift"].includes(i.kind) || i.side === "town" || i.at[2] < END_Z + 0.02) continue;
      const b = boxOf(i);
      const over = b.min.x < LANE_PLAN.gutter[1] - 0.01 && b.max.x > LANE_PLAN.gutter[0] + 0.01 && b.min.y < WATER_Y + 0.4 && b.max.z < LANE_PLAN.nearZ;
      expect(over, `${i.kind} at ${i.at}`).toBe(false);
    }
    const boat = boxOf(plan.items.find((i) => i.kind === "boat")!);
    expect(boat.max.x).toBeLessThan(LANE_X - 0.09);
    expect(boat.min.y).toBeLessThan(WATER_Y);
  });

  it("is thick on both sides of the lane where the letter runs: at least one thing for each metre, and never three metres bare", () => {
    const [far, from] = [END_Z, -30.4];
    const metres = (from - far) / UPM;
    for (const side of [(x: number) => x < LANE_X, (x: number) => x > LANE_X]) {
      // Weeds and leaves are not counted.
      const z = plan.items.filter((i) => side(i.at[0]) && i.side !== "town" && i.side !== "close" && !["weed", "drift"].includes(i.kind) && i.at[2] <= from && i.at[2] >= far).map((i) => i.at[2]).sort((a, b) => a - b);
      expect(z.length / metres).toBeGreaterThanOrEqual(1);
      for (let k = 1; k < z.length; k++) expect((z[k]! - z[k - 1]!) / UPM).toBeLessThan(3);
    }
  });

  it("stands each thing on its ground, within 2 cm", () => {
    for (const i of plan.items) {
      if (!i.foot || i.side === "town" || i.kind === "trough" || i.at[1] > -8.7) continue;
      const low = boxOf(i).min.y;
      const ground = i.side === "close" ? GROUND.close : i.side === "setts" ? GROUND.setts : GROUND.pavement;
      const off = (low - ground) / UPM;
      expect(off, `${i.kind} at ${i.at}`).toBeLessThan(0.02);
      // What grows is rooted: its stem may go a little into the ground.
      expect(off, `${i.kind} at ${i.at}`).toBeGreaterThan(["tree", "bush"].includes(i.kind) ? -0.06 : -0.02);
    }
  });

  it("no piece stands inside a front that a door opens in, and every shop has the front it was cut for", () => {
    const faces = laneFaces(THREE, houses);
    for (const s of plan.items.filter((i) => i.kind === "shop" && i.at[2] < -25)) {
      const f = faces.find((q) => Math.abs(q.x - s.at[0]) < 1e-6 && s.at[2] < q.z0 && s.at[2] > q.z1)!;
      expect(f).toBeTruthy();
      const half = (s.args.w! * UPM) / 2;
      expect(s.at[2] + half).toBeLessThanOrEqual(f.z0);
      expect(s.at[2] - half).toBeGreaterThanOrEqual(f.z1);
      const d = f.bays.find((b) => b.kind === 0)!;
      expect(Math.abs(d.z - s.at[2])).toBeGreaterThan(half + d.half - 0.02);
    }
  });

  it("is under 370k triangles in all, its lane under 240k, and its pictures lie inside the atlas", () => {
    const count = (is: LifeAt[]): number => is.reduce((n, i) => n + buildLife(THREE, [i]).getAttribute("position").count / 3, 0);
    expect(count(plan.items.filter((i) => i.side !== "town"))).toBeLessThan(240_000);
    expect(count(plan.items)).toBeLessThan(370_000);
    for (const [u, v, du, dv] of Object.values(SIGN_UV)) expect(u >= 0 && v >= 0 && u + du <= 1 && v + dv <= 1).toBe(true);
  });

  it("the night's lamplight stands in the streets and never inside a house", () => {
    // The picture the page reads: its alpha is the light of all the lamps in sight, times 0.2.
    const px = lampMap(THREE, plan).map.image.data as unknown as Uint16Array;
    const f = Float64Array.from({ length: px.length / 4 }, (_, i) => THREE.DataUtils.fromHalfFloat(px[i * 4 + 3]!) / 0.2);
    expect(f.every((v) => Number.isFinite(v) && v >= 0)).toBe(true);
    const at = (x: number, z: number): number => f[Math.floor(((z + 62) / 58) * 512) * 256 + Math.floor(((x + 14) / 28) * 256)]!;
    for (const h of plan.feet.filter((q) => Math.abs(q.x) < 11 && q.z > -58)) expect(at(h.x, h.z)).toBe(0);
    for (const l of plan.lamps.filter((q) => Math.abs(q.at[0]) < 13 && q.at[2] > -60)) expect(at(l.at[0], l.at[2])).toBeGreaterThan(0.5);
  });
});
