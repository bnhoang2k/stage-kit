import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { BROOK, SINK, aimWater, boatOnWater, boatSwell, brookStrip, brookSwell, pipeMiddle, townWaterStrip, waterLevel } from "../../bars/02-letter/scene/water.ts";
import { AT_SEA, END_Z, LANE_PLAN, LANE_X, OUTLET, PIPE, SEA_Y, WATER_Y, lateLetter } from "../../bars/02-letter/scene/route.ts";
import { seaHeight } from "../../bars/02-letter/scene/coded.ts";

// One water from the lane to the sea. The town's strip and the coast's brook read one level (water.ts waterLevel).

describe("the water's level along the route", () => {
  it("is the lane's WATER_Y up to the culvert's mouth and never above it", () => {
    expect(waterLevel(LANE_PLAN.nearZ)).toBe(WATER_Y);
    expect(waterLevel(END_Z + 0.2)).toBe(WATER_Y);
    for (let z = LANE_PLAN.nearZ; z > BROOK.z1; z -= 0.01) expect(waterLevel(z)).toBeLessThanOrEqual(WATER_Y);
  });
  it("has no step anywhere: from the lane down the pipe to the sea, no jump over 2 cm in 5 mm", () => {
    let worst = 0;
    for (let z = LANE_PLAN.nearZ; z > BROOK.z1; z -= 0.005) worst = Math.max(worst, Math.abs(waterLevel(z - 0.005) - waterLevel(z)));
    expect(worst).toBeLessThan(0.02);
  });
  it("lies at the sea's level a little past the outlet", () => {
    expect(waterLevel(OUTLET[2] - 3)).toBeCloseTo(SEA_Y, 6);
  });
});

describe("the pipe's middle line", () => {
  it("is three.js's centripetal Catmull-Rom through PIPE, as the street lays the tube", () => {
    const c = new THREE.CatmullRomCurve3(PIPE.map((p) => new THREE.Vector3(...p)), false, "centripetal");
    for (let i = 0; i <= 200; i++) {
      const p = c.getPoint(i / 200);
      expect(pipeMiddle(p.z)).toBeCloseTo(p.y, 2);
    }
  });
});

describe("the two meshes meet", () => {
  it("the town's strip runs from the lane to the outlet at the level's height", () => {
    const s = townWaterStrip(LANE_PLAN.gutter, LANE_PLAN.nearZ);
    const row = (j: number): number[] => Array.from(s.pos.subarray(j * s.across * 3, (j + 1) * s.across * 3));
    expect(row(0)[2]).toBe(LANE_PLAN.nearZ);
    expect(row(0)[0]).toBeCloseTo(LANE_PLAN.gutter[0], 6);
    expect(row(0)[(s.across - 1) * 3]).toBeCloseTo(LANE_PLAN.gutter[1], 6);
    const last = row(s.rows - 1);
    expect(last[2]).toBeCloseTo(OUTLET[2], 6);
    expect(last[1]).toBeCloseTo(waterLevel(OUTLET[2]), 5);
  });
  it("the brook's first row, on the route's middle, stands where the pipe's water ends: no step at the outlet", () => {
    const s = brookStrip();
    const mid = (s.across - 1) / 2;
    expect(s.pos[mid * 3]).toBeCloseTo(LANE_X, 6);
    expect(s.pos[mid * 3 + 2]).toBeCloseTo(OUTLET[2], 6);
    expect(s.pos[mid * 3 + 1]).toBeCloseTo(waterLevel(OUTLET[2]), 5);
    // Its edges lie at the sea's level.
    expect(s.pos[1]).toBeCloseTo(SEA_Y, 3);
  });
});

describe("the boat on the water", () => {
  it("its keel rides SINK under the level from the culvert to the outlet (the level is its path)", () => {
    for (let t = 21.5; t <= 25; t += 0.05) {
      const b = boatOnWater(t);
      if (b.z > END_Z - 0.5 || b.z < OUTLET[2]) continue;
      expect(Math.abs(waterLevel(b.z) - SINK - b.y)).toBeLessThan(0.05);
    }
  });
  it("is on the water from 18 to 30 s, and the uniforms are a pure function of the clock", () => {
    expect(boatOnWater(18).on).toBeGreaterThan(0.95);
    for (let t = 18.25; t <= 30; t += 0.25) expect(boatOnWater(t).on).toBe(1);
    expect(boatOnWater(17).on).toBe(0);
    const a = { uBoat: { value: new THREE.Vector4() }, uBoatR: { value: new THREE.Vector4() } };
    const b = { uBoat: { value: new THREE.Vector4() }, uBoatR: { value: new THREE.Vector4() } };
    aimWater(a, 24);
    aimWater(b, 29);
    aimWater(b, 24);
    expect(b.uBoat.value.toArray()).toEqual(a.uBoat.value.toArray());
    expect(b.uBoatR.value.toArray()).toEqual(a.uBoatR.value.toArray());
  });
});

// The boat sank at 30 s (the brook took the sea's swell, and 7 cm more, under a boat that rode none of it), and a piece of the
// sea laid under the flat brook showed its crests through it (the 28 s wedge). The brook and the boat now share one swell weight.
describe("the boat and the brook share the swell", () => {
  it("the brook is flat where the boat is at 30 s, and carries the whole swell before it fades over the sea", () => {
    expect(brookSwell(lateLetter(30).p[2])).toBe(0);
    expect(brookSwell(BROOK.fade[0])).toBe(1);
    expect(BROOK.fade[0]).toBeLessThanOrEqual(BROOK.sea[1]);
  });
  it("the boat rides as much of the swell as the water under it, and all of it at sea", () => {
    for (let t = 18; t < AT_SEA[0]; t += 0.05) {
      const z = lateLetter(t).p[2];
      expect(boatSwell(t, z)).toBe(brookSwell(z));
    }
    expect(boatSwell(31.5, lateLetter(31.5).p[2])).toBe(1);
  });
  it("from 26 to 31 s the brook under the boat stands no more than the rise's 3 cm over its keel plus SINK (it sits in it, not under it)", () => {
    for (let t = 26; t <= 31; t += 0.05) {
      const p = lateLetter(t).p;
      const w = brookSwell(p[2]);
      const swell = seaHeight(p[0], p[2], t);
      const keel = p[1] + swell * boatSwell(t, p[2]);
      const water = SEA_Y + swell * w + BROOK.over * w;
      expect(water - (keel + SINK)).toBeLessThanOrEqual(0.03);
    }
  });
});
