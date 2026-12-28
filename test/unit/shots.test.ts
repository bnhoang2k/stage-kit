import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { aimCamera, createShots, sway, trail } from "../../src/index.js";
import type { Framing, Vec3 } from "../../src/index.js";

const shot = (id: string, from: number) => ({ id, from });

describe("createShots", () => {
  const shots = createShots([shot("wide", 0), shot("near", 2), shot("sea", 5)]);

  it("holds a shot from its own time until the next one's", () => {
    expect([0, 1.999, 2, 4.999, 5, 60].map((t) => shots.at(t).id)).toEqual(["wide", "wide", "near", "near", "sea", "sea"]);
    expect(shots.at(-1).id).toBe("wide");
  });

  it("tells a shot's span and every cut", () => {
    expect(shots.span(3)).toEqual([2, 5]);
    expect(shots.span(9)).toEqual([5, Infinity]);
    expect(shots.cuts).toEqual([2, 5]);
  });

  it("gives the same shot whichever way the clock runs", () => {
    const ts = Array.from({ length: 80 }, (_, i) => i / 10);
    const there = ts.map((t) => shots.at(t).id);
    const back = [...ts].reverse().map((t) => shots.at(t).id);
    expect(back.reverse()).toEqual(there);
  });

  it("refuses an empty list, a shot out of order and a time that is no number, by name", () => {
    expect(() => createShots([])).toThrow(/at least one shot/);
    expect(() => createShots([shot("wide", 0), shot("near", 3), shot("sea", 3)])).toThrow(/"sea".*"near"/);
    expect(() => createShots([shot("wide", NaN)])).toThrow(/"wide"/);
  });
});

describe("trail", () => {
  it("is the thing's own place on a straight, even road, and a lag puts it that far behind", () => {
    const road = (t: number): Vec3 => [2 * t, 1, -t];
    trail(road, 0.5)(3).forEach((v, i) => expect(v).toBeCloseTo([6, 1, -3][i]!, 9));
    trail(road, 0.5, { lag: 0.25 })(3).forEach((v, i) => expect(v).toBeCloseTo([5.5, 1, -2.75][i]!, 9));
  });

  it("does not copy a quick tremble", () => {
    const shaky = (t: number): Vec3 => [Math.sin(t * 25), 0, 0];
    const most = (f: (t: number) => Vec3): number => Math.max(...Array.from({ length: 200 }, (_, i) => Math.abs(f(i / 50)[0])));
    expect(most(shaky)).toBeGreaterThan(0.99);
    expect(most(trail(shaky, 0.3))).toBeLessThan(0.25);
  });

  it("asks for no time outside its stretch", () => {
    const asked: number[] = [];
    const at = trail((t) => (asked.push(t), [t, 0, 0]), 1, { within: [2, 4] });
    at(1.5);
    at(4.2);
    expect(Math.min(...asked)).toBe(2);
    expect(Math.max(...asked)).toBe(4);
  });
});

describe("sway", () => {
  it("stays within its amount, moves on every axis, and is its own for each seed", () => {
    const s = Array.from({ length: 600 }, (_, i) => sway(i / 10, 0.01));
    for (const j of [0, 1, 2]) {
      const v = s.map((q) => q[j]!);
      expect(Math.max(...v.map(Math.abs))).toBeLessThanOrEqual(0.01);
      expect(Math.max(...v) - Math.min(...v)).toBeGreaterThan(0.01);
    }
    expect(sway(3, 0.01, 1)).not.toEqual(sway(3, 0.01, 2));
    expect(sway(3, 0.01, 1)).toEqual(sway(3, 0.01, 1));
  });
});

describe("aimCamera", () => {
  it("puts what it looks at in the middle of the picture, at the framing's field of view", () => {
    const c = new THREE.PerspectiveCamera(30, 1.6, 0.1, 100);
    aimCamera(c, { eye: [3, 2, 5], look: [0, 1, -4], fov: 50 });
    const p = new THREE.Vector3(0, 1, -4).project(c);
    expect(Math.hypot(p.x, p.y)).toBeLessThan(1e-6);
    expect(c.projectionMatrix.elements[5]).toBeCloseTo(1 / Math.tan((25 * Math.PI) / 180), 6);
  });

  it("turns the picture clockwise for a roll above 0", () => {
    const c = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
    aimCamera(c, { eye: [0, 0, 5], look: [0, 0, 0], roll: 0.2, fov: 30 });
    const up = new THREE.Vector3(0, 1, 0).project(c);
    expect(up.x).toBeGreaterThan(0);
    expect(c.fov).toBe(30);
  });

  it("never takes the field of view of the shot before: a framing without one is refused, and the camera stays as it was", () => {
    const c = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
    aimCamera(c, { eye: [0, 0, 5], look: [0, 0, 0], fov: 30 });
    const before = c.matrixWorld.clone();
    // @ts-expect-error the type asks for it too
    expect(() => aimCamera(c, { eye: [1, 0, 5], look: [0, 0, 0] })).toThrow(/fov/);
    expect(c.matrixWorld.equals(before)).toBe(true);
    // One default for a whole crew, which a shot may set its own over: the way a list of shots gives it.
    aimCamera(c, { fov: 45, ...({ eye: [1, 0, 5], look: [0, 0, 0] } satisfies Framing) });
    expect(c.fov).toBe(45);
  });
});
