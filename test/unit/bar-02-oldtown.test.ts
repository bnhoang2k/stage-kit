import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { LANE_WALLS, STREET_LEVEL, townLayout, type HouseAt } from "../../bars/02-letter/scene/houses.ts";
import { buildTown, columns, outskirts, ridgeOf } from "../../bars/02-letter/scene/oldtown.ts";
import { OUTLET } from "../../bars/02-letter/scene/route.ts";
import { Set3 } from "../../bars/02-letter/scene/set.ts";
import { pose } from "../../bars/02-letter/scene/take.ts";

const ROOF: [number, number, number] = [-0.3, -2.42, -27.4];
const real = townLayout(ROOF, OUTLET[2], true);
const old = townLayout(ROOF, OUTLET[2]);

/** What a passer-by tells a house by. */
type Look = { height: number; roof: string; wall: string; win: string };
/** Neighbours that read as copies: one height within 5%, or one window style, or both one roof and one wall. */
const copies = (list: Look[]): number => {
  let n = 0;
  for (let i = 1; i < list.length; i++) {
    const [a, b] = [list[i - 1]!, list[i]!];
    if (Math.abs(a.height - b.height) / Math.max(a.height, b.height) < 0.05 || a.win === b.win || (a.roof === b.roof && a.wall === b.wall)) n++;
  }
  return n;
};
const lookNow = columns(real.houses).map((c) => c.map((u): Look => ({ height: ridgeOf(u) - u.ground, roof: u.roof.kind, wall: u.wall.kind, win: u.win.kind })));
/** The old town by the same marks. Its roof and its window come from its type, and every wall is one stone. */
const lookThen = Array.from({ length: 12 }, (_, col) => old.houses.filter((h) => h.stand && h.col === col).map((h): Look => ({ height: h.top - STREET_LEVEL, roof: "type " + h.type, wall: "stone", win: h.type === 2 || h.type === 3 ? "short" : "tall" })));

describe("the old town (?look=real)", () => {
  it("has no two neighbours down a street that read as copies; the old town had them all over", () => {
    expect(lookNow.reduce((a, c) => a + copies(c), 0)).toBe(0);
    const pairs = lookThen.reduce((a, c) => a + c.length - 1, 0);
    expect(lookThen.reduce((a, c) => a + copies(c), 0) / pairs).toBeGreaterThan(0.6);
  });

  it("is mostly two and three storeys, with every kind of roof, wall and window in it", () => {
    const all = columns(real.houses).flat();
    const share = (f: (n: number) => boolean): number => all.filter((u) => f(u.floors)).length / all.length;
    expect(share((n) => n === 2 || n === 3)).toBeGreaterThan(0.6);
    expect(share((n) => n >= 5)).toBeLessThan(0.12);
    for (const key of ["roof", "wall", "win"] as const) {
      const by = new Map<string, number>();
      for (const u of all) by.set(u[key].kind, (by.get(u[key].kind) ?? 0) + 1);
      expect(by.size).toBe(6);
      expect(Math.max(...by.values()) / all.length).toBeLessThan(0.45);
    }
    expect(outskirts().length).toBeGreaterThan(100);
  });

  it("keeps the lane's houses where they stood, and the stars' generator", () => {
    const mark = (h: HouseAt): unknown[] => [h.i, h.x, h.z, h.w, h.sx, h.sz, h.type, h.turn, h.stand];
    for (const i of LANE_WALLS) expect(mark(real.houses[i]!)).toEqual(mark(old.houses[i]!));
    expect(real.houses.map((h) => h.stand)).toEqual(old.houses.map((h) => h.stand));
    const [a, b] = [townLayout(ROOF, OUTLET[2], true).rnd, townLayout(ROOF, OUTLET[2]).rnd];
    expect(Array.from({ length: 50 }, a)).toEqual(Array.from({ length: 50 }, b));
    expect(old.houses.every((h) => h.units === undefined)).toBe(true);
  });

  it("is the same town every time it is grown", () => {
    expect(JSON.stringify(townLayout(ROOF, OUTLET[2], true).houses)).toBe(JSON.stringify(real.houses));
  });

  it("stays clear of the camera, and of the letter until it lands", () => {
    const pic = (): object => ({ color: new THREE.Texture(), normal: new THREE.Texture(), rough: new THREE.Texture() });
    const s = new Set3(THREE as never, 0, [0, 0, 1], undefined, { front: pic(), back: pic() } as never);
    s.real = true;
    const eye: THREE.Vector3[] = [];
    const paper: THREE.Vector3[] = [];
    // To 22 s: after that the boat is in the pipe.
    for (let t = 4.5; t < 22; t += 0.05) {
      pose(s, t);
      eye.push(s.camera.position.clone());
      if (t < 13 || t > 16.6) paper.push(s.letter.group.position.clone());
    }
    const town = buildTown(THREE, real.houses, []);
    const parts = [...town.bands, town.landing].flatMap((b) => [b.fabric, b.roof, b.pane]);
    const tri = new THREE.Triangle();
    const near = (path: THREE.Vector3[]): number => {
      const box = new THREE.Box3().setFromPoints(path).expandByScalar(0.5);
      const [q, tb] = [new THREE.Vector3(), new THREE.Box3()];
      let least = Infinity;
      for (const g of parts) {
        const pos = g.getAttribute("position");
        const idx = g.index!.array;
        for (let i = 0; i < idx.length; i += 3) {
          tri.a.fromBufferAttribute(pos, idx[i]!);
          tri.b.fromBufferAttribute(pos, idx[i + 1]!);
          tri.c.fromBufferAttribute(pos, idx[i + 2]!);
          tb.setFromPoints([tri.a, tri.b, tri.c]);
          if (!tb.intersectsBox(box)) continue;
          tb.expandByScalar(Math.min(least, 0.5));
          for (const p of path) if (tb.containsPoint(p)) least = Math.min(least, tri.closestPointToPoint(p, q).distanceTo(p));
        }
      }
      return least;
    };
    const [a, b] = [near(eye), near(paper)];
    console.log("clear of the camera", a, "of the letter", b, "triangles", town.tris);
    // Farther than the camera's near plane and half the letter's width out of doors.
    expect(a).toBeGreaterThan(0.12);
    expect(b).toBeGreaterThan(0.12);
  }, 60_000);
});
