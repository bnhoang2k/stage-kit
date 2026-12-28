import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { GROUND_GRID, STREET_LEVEL, buildHouse, footOf, groundFeet, houseMatrix, landingFoot, landingHouse, laneFeet, townLayout, type HouseAt, type LaneFoot } from "../../bars/02-letter/scene/houses.ts";
import { END_Z, LANE_PLAN, LANE_X, OUTLET, STREET_Y, WATER_Y } from "../../bars/02-letter/scene/route.ts";
import { SURFACES, type Pictures } from "../../bars/02-letter/scene/surfaces.ts";
import { codeMaterial, setYardFeet } from "../../bars/02-letter/scene/coded.ts";
import { newWaterLight } from "../../bars/02-letter/scene/coast.ts";
import { makeStreet } from "../../bars/02-letter/scene/street.ts";
import { KIT_BARREL_BACK, KIT_NEAR_Z, kitGroundUVs } from "../../bars/02-letter/scene/kitlane.ts";

// What stands in the lane is set against the fronts along it (lifeplan.ts). Their feet come from the town's layout (houses.ts laneFeet),
// never from a table typed in by hand, and they must lie where the houses' walls meet the street.

const ROOF: [number, number, number] = [-0.3, -2.42, -27.4];

/** A house's walls where they meet the street, read off its own geometry (not footOf's arithmetic): its walls run on down under the
 * street (houses.ts), so the box of its walls' vertices below the street, in the world's frame. */
function wallFoot(h: HouseAt): { x0: number; x1: number; z0: number; z1: number } {
  return footBelowStreet(buildHouse(THREE, h.type).applyMatrix4(houseMatrix(THREE, h)));
}
function footBelowStreet(g: THREE.BufferGeometry): { x0: number; x1: number; z0: number; z1: number } {
  const p = g.getAttribute("position");
  const uv = g.getAttribute("uv");
  const b = { x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity };
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    // A downpipe (its u is PIPE_MARK, 60) runs down past the street too, but it stands off the wall: it is not the wall's foot.
    if (y > STREET_LEVEL - 0.05 || uv.getX(i) > 59.5) continue;
    b.x0 = Math.min(b.x0, p.getX(i));
    b.x1 = Math.max(b.x1, p.getX(i));
    b.z0 = Math.min(b.z0, p.getZ(i));
    b.z1 = Math.max(b.z1, p.getZ(i));
  }
  return b;
}

/** The lane's fronts as the houses' own geometry puts them: [z near, z far, x of the face toward the lane, eaves], each side near to far. */
function geometryFeet(houses: readonly HouseAt[]): { setts: LaneFoot[]; pavement: LaneFoot[] } {
  const setts: LaneFoot[] = [];
  const pavement: LaneFoot[] = [];
  for (const h of houses) {
    if (!h.stand) continue;
    const b = wallFoot(h);
    if (!(b.z0 < LANE_PLAN.nearZ && b.z1 > END_Z)) continue;
    if (h.x < LANE_PLAN.road && b.x1 > LANE_PLAN.road - 1) setts.push([b.z1, b.z0, b.x1, h.top]);
    if (h.x > LANE_PLAN.houseBack && b.x0 < LANE_PLAN.houseBack + 1) pavement.push([b.z1, b.z0, b.x0, h.top]);
  }
  // The landing house: its own geometry, placed where take.ts places it (the slates' spine over ROOF).
  const lb = footBelowStreet(landingHouse(THREE).translate(ROOF[0] + 0.9, ROOF[1] - 1.04, ROOF[2] - 0.3));
  pavement.push([lb.z1, lb.z0, lb.x0, ROOF[1] - 1.04]);
  for (const s of [setts, pavement]) s.sort((a, b) => b[0] - a[0]);
  return { setts, pavement };
}

/** The largest difference between two sets of fronts, Infinity if they differ in count. */
function feetGap(a: { setts: readonly LaneFoot[]; pavement: readonly LaneFoot[] }, b: { setts: readonly LaneFoot[]; pavement: readonly LaneFoot[] }): number {
  let m = 0;
  for (const k of ["setts", "pavement"] as const) {
    if (a[k].length !== b[k].length) return Infinity;
    a[k].forEach((r, i) => r.forEach((v, j) => (m = Math.max(m, Math.abs(v - b[k][i]![j]!)))));
  }
  return m;
}

describe("the lane's fronts (laneFeet)", () => {
  const { houses } = townLayout(ROOF, OUTLET[2]);
  const feet = laneFeet(houses, ROOF);

  it("are the feet of the houses' own walls along the lane, within 1e-3", () => {
    const geo = geometryFeet(houses);
    expect(feet.setts.length).toBe(8);
    expect(feet.pavement.length).toBe(7);
    expect(feetGap(feet, geo)).toBeLessThan(1e-3);
  });
  it("would fail if a lane house moved by 0.01", () => {
    for (const side of ["setts", "pavement"] as const) {
      const moved = houses.map((h) => ({ ...h }));
      const front = feet[side][2]!;
      const h = moved.find((q) => q.stand && Math.abs(footOf(q).z + footOf(q).hz - front[0]) < 1e-9)!;
      h.x += 0.01;
      expect(feetGap(feet, geometryFeet(moved))).toBeGreaterThan(5e-3);
      h.x -= 0.01;
      h.z -= 0.01;
      expect(feetGap(feet, geometryFeet(moved))).toBeGreaterThan(5e-3);
    }
  });
  it("hold the landing house, whose wall is the pavement's edge", () => {
    const l = landingFoot(ROOF);
    expect(feet.pavement).toContainEqual([l.z + l.hz, l.z - l.hz, LANE_PLAN.kerb, l.top]);
    expect(l.x - l.hx).toBeCloseTo(LANE_PLAN.kerb, 12);
  });
});

describe("the lane's width", () => {
  it("holds the lane's plan: setts from -4.45, the gutter 0.7 wide on LANE_X, the pavement to -1.9 and on to -1.5", () => {
    expect(LANE_PLAN).toEqual({ road: -4.45, gutter: [LANE_X - 0.35, LANE_X + 0.35], kerb: -1.9, houseBack: -1.5, nearZ: -15 });
    expect(LANE_X).toBe(-2.6);
  });
  it("is what the street lays in the kit's stone, up to where the kit's own ground starts: setts, the channel between its kerbs, flags", () => {
    const pics: Pictures = { of: (name) => codeMaterial(THREE, SURFACES[name]!.code!), paper: {} as Pictures["paper"], scans: [] };
    const held = { town: newWaterLight(THREE), outlet: newWaterLight(THREE) };
    const stone = (name: string): THREE.Material => new THREE.MeshStandardMaterial({ name });
    const street = makeStreet(THREE, pics, held, { nearZ: KIT_NEAR_Z, barrelBack: KIT_BARREL_BACK, ground: { setts: stone("setts"), flags: stone("flags"), kerb: stone("kerb"), uvs: kitGroundUVs } });
    const slabs = street.group.children.flatMap((o) => {
      const m = o as THREE.Mesh;
      if (!(m.geometry instanceof THREE.BoxGeometry)) return [];
      const { width, height, depth } = m.geometry.parameters;
      const at = (mid: number, size: number): [number, number] => [+(mid - size / 2).toFixed(6), +(mid + size / 2).toFixed(6)];
      return [{ stone: (m.material as THREE.Material).name, x: at(m.position.x, width), top: at(m.position.y, height)[1] - STREET_Y, z: at(m.position.z, depth) }];
    });
    expect(slabs.map((s) => [s.stone, ...s.x])).toEqual([
      ["setts", -4.45, -3.045],
      ["kerb", -3.045, -2.965],
      ["kerb", -2.25, -2.19],
      ["flags", -2.19, -1.5],
      ["kerb", -2.95, -2.25],
    ]);
    // Each runs the whole way, and the channel's bed lies under the water, which lies under the stones beside it.
    for (const s of slabs) expect(s.z).toEqual([KIT_NEAR_Z, LANE_PLAN.nearZ]);
    const bed = slabs[4]!.top;
    expect(bed).toBeLessThan(WATER_Y - STREET_Y);
    for (const s of slabs.slice(0, 4)) expect(s.top).toBeGreaterThan(WATER_Y - STREET_Y);
  });
});

describe("the closes' ground (groundFeet)", () => {
  const { houses } = townLayout(ROOF, OUTLET[2]);
  const d = groundFeet(houses);
  it("holds each standing house at its grid place, its half extents packed, and nothing for a cleared one", () => {
    expect(d.length).toBe(GROUND_GRID.cols * GROUND_GRID.rows * 4);
    for (const h of houses) {
      const [x, z, packed, top] = [d[h.i * 4]!, d[h.i * 4 + 1]!, d[h.i * 4 + 2]!, d[h.i * 4 + 3]!];
      if (!h.stand) {
        expect(packed).toBe(0);
        continue;
      }
      const f = footOf(h);
      expect(h.i % 12).toBe(Math.floor((x - 0.4) / 2.3 + 5.5 + 0.5));
      expect(Math.floor(h.i / 12)).toBe(Math.floor((-z - 6.5) / 2.5 + 0.5));
      expect(Math.abs(Math.floor(packed) * 0.001 - f.hx)).toBeLessThan(1e-3);
      expect(Math.abs((packed % 1) - f.hz)).toBeLessThan(1e-4);
      expect(top).toBeCloseTo(f.top, 5);
      // Its footprint is its walls' foot (its own geometry).
      const b = wallFoot(h);
      expect(Math.max(Math.abs(b.x0 - (f.x - f.hx)), Math.abs(b.x1 - (f.x + f.hx)), Math.abs(b.z0 - (f.z - f.hz)), Math.abs(b.z1 - (f.z + f.hz)))).toBeLessThan(1e-3);
    }
  });
  it("reaches the ground's shader, with the landing house's foot; before that no house darkens it", () => {
    const yard = codeMaterial(THREE, SURFACES["Yard"]!.code!);
    const u = yard.userData["yard"] as { uFeet: { value: THREE.DataTexture }; uLand: { value: THREE.Vector4 }; uLandTop: { value: number } };
    expect(Array.from(u.uFeet.value.image.data as unknown as Float32Array)).toEqual([0, 0, 0, 0]);
    const l = landingFoot(ROOF);
    setYardFeet(THREE, yard, d, l);
    expect(u.uFeet.value.image.data).toBe(d);
    expect(u.uLand.value.toArray()).toEqual([l.x, l.z, l.hx, l.hz]);
    expect(u.uLandTop.value).toBe(l.top);
    expect(() => setYardFeet(THREE, codeMaterial(THREE, SURFACES["Slate"]!.code!), d, l)).toThrow("is not a yard surface");
  });
});
