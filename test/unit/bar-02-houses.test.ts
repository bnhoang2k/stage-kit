import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { CROW, CROW_MARK, CROW_STONE, GROUND_OPENINGS, HOUSE_TYPES, LANDING, LANE_MID, LANE_WALLS, SLOTS, STREET_LEVEL, TOWN_GRID, buildHouse, houseMatrix, landingDressing, landingHouse, landingSkews, groundBay, laneFronts, runOf, shaderRows, streetUnder, townLayout } from "../../bars/02-letter/scene/houses.ts";
import { at, gable } from "../../bars/02-letter/scene/shapes.ts";
import { OUTLET } from "../../bars/02-letter/scene/route.ts";

const ROOF: [number, number, number] = [-0.3, -2.42, -27.4];
// The old house (one gable, the first houses of take.ts) filled x and z to 0.57 either side and stood 1.0126 above its walls' top (its pots).
const OLD_HALF = 0.57;
const OLD_TOP = 1.0126;

/** The town as it was first placed: the same generator and draws, every house a uniform cube of side w. */
function oldTown(): { houses: { x: number; z: number; top: number; w: number; stand: boolean }[]; next: number } {
  let seed = 7;
  const rnd = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const houses = [];
  for (let i = 0; i < 300; i++) {
    const row = Math.floor(i / 12);
    const col = (i % 12) - 5.5;
    const x = col * 2.3 + (rnd() - 0.5) * 0.5 + 0.4;
    const z = -6.5 - row * 2.5 + (rnd() - 0.5) * 0.5;
    const side = Math.max(0, Math.abs(x - 0.4) - 1.6);
    const top = -3.3 - rnd() * 0.5 + Math.min(side * (0.28 + 0.3 * rnd()), 2.6);
    const w = 1.5 + rnd() * 0.3;
    rnd();
    const onRoof = Math.abs(x - ROOF[0] - 0.9) < 3.6 && Math.abs(z - ROOF[2] + 0.3) < 2.9;
    const inLane = x > -4.4 && x < -1.5 && z > OUTLET[2] - 1.9 && z < -15;
    houses.push({ x, z, top, w, stand: !(onRoof || inLane) });
  }
  return { houses, next: rnd() };
}

describe("house types", () => {
  // The tall land carries its crow steps' cap stones and skewputts: at most 520 triangles; every other type 420.
  const MAX_TRIS = [420, 420, 520, 420, 420];
  for (const type of HOUSE_TYPES) {
    it(`type ${type} fits the old house's box, has a group per slot, no NaN and at most ${MAX_TRIS[type]} triangles`, () => {
      const g = buildHouse(THREE, type);
      g.computeBoundingBox();
      const b = g.boundingBox!;
      expect(Math.max(-b.min.x, b.max.x, -b.min.z, b.max.z)).toBeLessThanOrEqual(OLD_HALF);
      expect(b.max.y).toBeLessThanOrEqual(1.0);
      expect(b.min.y).toBeLessThanOrEqual(-8);
      expect(g.groups.map((q) => q.materialIndex)).toEqual(SLOTS.map((_, k) => k));
      const pos = g.getAttribute("position").array;
      expect([...pos].every(Number.isFinite)).toBe(true);
      expect([...g.getAttribute("uv").array].every(Number.isFinite)).toBe(true);
      expect(g.index!.count / 3).toBeLessThanOrEqual(MAX_TRIS[type]!);
    });
  }
});

describe("the tall land's crow steps", () => {
  const g = buildHouse(THREE, 2);
  const pos = g.getAttribute("position");
  const uv = g.getAttribute("uv");
  const idx = g.index!.array;
  /** The corners of the triangles of one slot whose texture coordinate passes `keep`. */
  const pick = (slot: number, keep: (u: number, v: number) => boolean): THREE.Vector3[] => {
    const q = g.groups.find((x) => x.materialIndex === slot)!;
    const out: THREE.Vector3[] = [];
    for (let k = q.start; k < q.start + q.count; k++) {
      const i = idx[k]!;
      if (keep(uv.getX(i), uv.getY(i))) out.push(new THREE.Vector3(pos.getX(i), pos.getY(i), pos.getZ(i)));
    }
    return out;
  };
  const wall = pick(SLOTS.indexOf("Wall"), (u) => Math.abs(u - (2 * CROW_MARK + 0.5)) < 1e-4);
  const caps = pick(SLOTS.indexOf("Dressing"), (_, v) => Math.abs(v - CROW_STONE) < 1e-4);

  it("has at most 520 triangles, the same bounds and the same body as before the caps", () => {
    expect(g.index!.count / 3).toBeLessThanOrEqual(520);
    g.computeBoundingBox();
    const b = g.boundingBox!;
    // The tall land: x ±0.4237 (its gutters), z ±0.535 (its gable windows' sills), from -8 to 0.938 (its pots).
    expect(b.min.x).toBeCloseTo(-0.4237, 4);
    expect(b.max.x).toBeCloseTo(0.4237, 4);
    expect(b.min.z).toBeCloseTo(-0.535, 4);
    expect(b.max.z).toBeCloseTo(0.535, 4);
    expect(b.max.y).toBeCloseTo(0.938, 4);
    // The footprint: the walls below the eaves stand at x ±0.35, z ±0.5, as they did.
    const body = pick(SLOTS.indexOf("Wall"), (u) => u >= 2 * 20 && u < 2 * 26).filter((p) => p.y < -0.1);
    expect(Math.max(...body.map((p) => Math.abs(p.x)))).toBeCloseTo(CROW.hx, 6);
    expect(Math.max(...body.map((p) => Math.abs(p.z)))).toBeCloseTo(0.5, 6);
  });

  it("its two gables' walls, caps and skewputts are symmetric about the ridge", () => {
    expect(wall.length).toBeGreaterThan(0);
    expect(caps.length).toBeGreaterThan(0);
    for (const set of [wall, caps]) {
      const key = (p: THREE.Vector3): string => [p.x, p.y, p.z].map((v) => (Math.abs(v) < 5e-6 ? 0 : v).toFixed(5)).join(",");
      const have = new Set(set.map(key));
      for (const p of set) expect(have.has(key(new THREE.Vector3(-p.x, p.y, p.z)))).toBe(true);
    }
  });

  it("caps every tread, CAP over it and overhanging its riser, the +z gable's apex left to its stack; a skewputt at each foot", () => {
    const { e, s1, s2, y1, y2, y3, cap, ox, oz, t } = CROW;
    const near = (a: number, b: number): boolean => Math.abs(a - b) < 1e-5;
    // The treads' tops: each step's cap top, on both gables (the +z gable's apex has none).
    for (const zs of [-1, 1]) {
      const z = zs * 0.47;
      const on = caps.filter((p) => Math.abs(p.z - z) <= t / 2 + oz + 1e-6);
      const tops = (y: number): THREE.Vector3[] => on.filter((p) => near(p.y, y + cap));
      for (const s of [-1, 1]) {
        expect(tops(y1).some((p) => near(p.x, s * (e + ox)))).toBe(true);
        expect(tops(y2).some((p) => near(p.x, s * (s1 + ox)))).toBe(true);
      }
      expect(tops(y3).length > 0).toBe(zs < 0);
      // Caps stand out past the gable's faces by OZ; no cap reaches past the house's eaves.
      expect(Math.max(...on.map((p) => Math.abs(p.z)))).toBeCloseTo(0.47 + t / 2 + oz, 6);
      // Two skewputts, below the first tread, jutting past the wall's end.
      const putts = on.filter((p) => p.y < y1 - 0.01);
      expect(Math.max(...putts.map((p) => p.x))).toBeCloseTo(e + CROW.putt.out, 6);
      expect(Math.min(...putts.map((p) => p.x))).toBeCloseTo(-e - CROW.putt.out, 6);
    }
    // The wall keeps no level face: its treads are under the caps, its foot inside the body.
    expect(s2).toBeLessThan(s1);
    const q = g.groups.find((x) => x.materialIndex === SLOTS.indexOf("Wall"))!;
    const n = g.getAttribute("normal");
    for (let k = q.start; k < q.start + q.count; k++) {
      const i = idx[k]!;
      if (Math.abs(uv.getX(i) - (2 * CROW_MARK + 0.5)) < 1e-4) expect(Math.abs(n.getY(i))).toBeLessThan(0.9);
    }
  });
});

describe("townLayout", () => {
  const { houses, rnd } = townLayout(ROOF, OUTLET[2]);
  const old = oldTown();
  it("keeps every place, width and clearing, and leaves the stars' generator where it was", () => {
    expect(houses.length).toBe(300);
    houses.forEach((h, i) => {
      const o = old.houses[i]!;
      expect([h.x, h.z, h.w, h.stand]).toEqual([o.x, o.z, o.w, o.stand]);
    });
    expect(rnd()).toBe(old.next);
  });
  it("every house stays inside its old box, and its walls reach the ground", () => {
    const boxes = HOUSE_TYPES.map((t) => {
      const g = buildHouse(THREE, t);
      g.computeBoundingBox();
      return g.boundingBox!;
    });
    houses.forEach((h, i) => {
      if (!h.stand) return;
      const o = old.houses[i]!;
      const b = boxes[h.type]!.clone().applyMatrix4(houseMatrix(THREE, h));
      const e = 1e-6;
      expect(Math.max(o.x - b.min.x, b.max.x - o.x)).toBeLessThanOrEqual(OLD_HALF * o.w + e);
      expect(Math.max(o.z - b.min.z, b.max.z - o.z)).toBeLessThanOrEqual(OLD_HALF * o.w + e);
      expect(b.max.y).toBeLessThanOrEqual(o.top + OLD_TOP * o.w + e);
      expect(h.top - 8 * h.sy * h.w).toBeLessThan(-9);
      for (const s of [h.sx, h.sy, h.sz]) expect(s).toBeLessThanOrEqual(1);
    });
  });
  it("the lane's walls face the lane and keep their footprint; tall lands are at most 12 in 100", () => {
    for (const i of LANE_WALLS) {
      const h = houses[i]!;
      expect(h.stand).toBe(true);
      expect([0, Math.PI]).toContain(h.turn);
      expect([h.sx, h.sz]).toEqual([1, 1]);
    }
    const standing = houses.filter((h) => h.stand);
    expect(standing.filter((h) => h.type === 2).length).toBeLessThanOrEqual(0.12 * standing.length);
    expect(new Set(standing.map((h) => h.type)).size).toBe(5);
  });
  it("the wall shader's run key (from the house's place, in 32-bit floats) is the layout's own column and band", () => {
    const f = Math.fround;
    for (const h of houses) {
      const x = f(h.x);
      const z = f(h.z);
      const col = Math.floor(f(f(f(x - f(0.4)) / f(2.3)) + 6));
      const row = Math.floor(f(f(f(-z - f(6.5)) / f(2.5)) + f(0.5)));
      expect([col, row]).toEqual([h.col, h.row]);
      expect(runOf(h.x, h.z)).toEqual([col, Math.floor(row / 3)]);
      expect(h.run).toBe(col + ":" + Math.floor(row / 3));
    }
  });
});

describe("the landing house", () => {
  const { half, rise, depth, over, thick } = LANDING;
  /** The positions in one material group of an indexed geometry, as [x, y, z] triples. */
  const groupPoints = (g: THREE.BufferGeometry, slot: number): number[][] => {
    const gr = g.groups.find((q) => q.materialIndex === slot)!;
    const p = g.getAttribute("position");
    const idx = g.index!.array;
    const out: number[][] = [];
    for (let i = gr.start; i < gr.start + gr.count; i++) out.push([p.getX(idx[i]!), p.getY(idx[i]!), p.getZ(idx[i]!)]);
    return out;
  };
  it("is one body of stone and its old slates, a group per slot, no NaN, in the old house's bounds", () => {
    const g = landingHouse(THREE);
    expect(g.groups.map((q) => q.materialIndex)).toEqual(SLOTS.map((_, k) => k));
    expect([...g.getAttribute("position").array].every(Number.isFinite)).toBe(true);
    expect([...g.getAttribute("uv").array].every(Number.isFinite)).toBe(true);
    // The same bounds as the box and gable it replaces (the first houses of take.ts).
    const roof = gable(THREE, half, rise, depth, over, thick);
    const old = new THREE.Box3();
    for (const o of [...roof.slate, ...roof.wall, at(THREE, new THREE.BoxGeometry(2 * half, 8, depth), [0, -4, 0])]) old.union(new THREE.Box3().setFromBufferAttribute(o.getAttribute("position") as THREE.BufferAttribute));
    g.computeBoundingBox();
    for (const k of ["min", "max"] as const) expect(g.boundingBox![k].distanceTo(old[k])).toBeLessThan(1e-6);
    // Its slates are gable()'s own, unmoved.
    const slate = groupPoints(g, 1);
    const ref = roof.slate.flatMap((s) => { const n = s.index!.array; const p = s.getAttribute("position"); return [...n].map((i) => [p.getX(i), p.getY(i), p.getZ(i)]); });
    expect(slate).toEqual(ref);
    // The body's wall is the wall: its gable ends reach the apex, its foot the street.
    const wall = groupPoints(g, 0);
    expect(Math.max(...wall.map((v) => v[1]!))).toBeCloseTo(rise, 6);
    expect(Math.min(...wall.map((v) => v[1]!))).toBeCloseTo(-8, 6);
  });
  it("its dressing has a group per slot and no NaN; its skews stand at most 0.03 above the slates, out of the letter's slide", () => {
    const g = landingDressing(THREE);
    expect(g.groups.map((q) => q.materialIndex)).toEqual(SLOTS.map((_, k) => k));
    expect([...g.getAttribute("position").array].every(Number.isFinite)).toBe(true);
    expect([...g.getAttribute("uv").array].every(Number.isFinite)).toBe(true);
    const a = Math.atan2(rise, half);
    const dress = groupPoints(g, 4);
    // Above the eaves the dressed stone is only on the gable ends (the letter slides off the near eave at z 0 to 0.3).
    for (const [x, y, z] of dress) if (y! > 0) expect(Math.abs(z!)).toBeGreaterThanOrEqual(depth / 2);
    // Away from the apex, where the two copes cross, no skew stands more than 0.03 above the slates' top.
    for (const [x, y, z] of dress) if (Math.abs(z!) > 1.71 && Math.abs(x!) > 0.1) expect(y!).toBeLessThanOrEqual(rise * (1 - Math.abs(x!) / half) + (thick + 0.03) / Math.cos(a) + 1e-6);
    // Both gables carry their windows (an attic light and two to each of three storeys, one of each of the top two blocked) and
    // their tie-plates.
    expect(groupPoints(g, 3).filter((v) => Math.abs(v[2]!) > depth / 2).length / 6).toBe(2 * 5);
    expect(groupPoints(g, 5).filter((v) => Math.abs(v[2]!) > depth / 2).length).toBeGreaterThan(0);
  });
  it("its near gable's skews are flush: nothing stands proud of the slates' top plane, or past the slates' end", () => {
    const g = landingSkews(THREE);
    expect(g.groups.map((q) => q.materialIndex)).toEqual(SLOTS.map((_, k) => k));
    expect([...g.getAttribute("position").array].every(Number.isFinite)).toBe(true);
    expect([...g.getAttribute("uv").array].every(Number.isFinite)).toBe(true);
    const stone = groupPoints(g, 4);
    expect(stone.length).toBeGreaterThan(0);
    expect(stone.length).toBe(g.index!.count);
    const a = Math.atan2(rise, half);
    for (const [x, y, z] of stone) {
      // Over the slates' end on the near gable, and never past it.
      expect(z!).toBeGreaterThan(depth / 2);
      expect(z!).toBeLessThanOrEqual(depth / 2 + over + 1e-6);
      // Height over the slates' top plane on its own side, measured square to it (the copes cross at the apex: |x| 0.1 left out).
      if (Math.abs(x!) > 0.1) expect((y! - rise * (1 - Math.abs(x!) / half)) * Math.cos(a) - thick).toBeLessThanOrEqual(1e-4);
    }
    // At the apex they end where the slates' tops do, not past it.
    expect(Math.max(...stone.map((v) => v[1]!))).toBeLessThanOrEqual(rise + thick * Math.cos(a) + 1e-4);
  });
});

describe("the lane's fronts", () => {
  const { houses } = townLayout(ROOF, OUTLET[2]);
  const g = laneFronts(THREE, houses);
  it("are one geometry, a group per slot, no NaN, at most 3000 triangles", () => {
    expect(g.groups.map((q) => q.materialIndex)).toEqual(SLOTS.map((_, k) => k));
    expect([...g.getAttribute("position").array].every(Number.isFinite)).toBe(true);
    expect([...g.getAttribute("uv").array].every(Number.isFinite)).toBe(true);
    expect(g.index!.count / 3).toBeLessThanOrEqual(3000);
    // Only dressed stone and iron: no wall, slate, clay or window.
    for (const k of [0, 1, 2, 3]) expect(g.groups[k]!.count).toBe(0);
    expect(g.groups[4]!.count).toBeGreaterThan(0);
    expect(g.groups[5]!.count).toBeGreaterThan(0);
  });
  it("stand at most 0.015 (local) out of a lane house's long walls, inside its footprint, from the street to its eaves", () => {
    const lane = LANE_WALLS.map((i) => houses[i]!);
    const inv = lane.map((h) => houseMatrix(THREE, h).invert());
    const p = g.getAttribute("position");
    const v = new THREE.Vector3();
    const seen = new Set<number>();
    for (let i = 0; i < p.count; i++) {
      // The vertex belongs to the lane house it lies nearest (in the street plane).
      let best = 0;
      for (let k = 1; k < lane.length; k++) if (Math.hypot(p.getX(i) - lane[k]!.x, p.getZ(i) - lane[k]!.z) < Math.hypot(p.getX(i) - lane[best]!.x, p.getZ(i) - lane[best]!.z)) best = k;
      seen.add(best);
      const h = lane[best]!;
      v.set(p.getX(i), p.getY(i), p.getZ(i)).applyMatrix4(inv[best]!);
      const hx = h.type === 2 ? 0.35 : 0.5;
      expect(Math.abs(v.x)).toBeLessThanOrEqual(hx + 0.015 + 1e-6);
      expect(Math.abs(v.z)).toBeLessThanOrEqual(0.5 + 1e-6);
      expect(v.y).toBeLessThanOrEqual(0);
      expect(p.getY(i)).toBeGreaterThanOrEqual(streetUnder(h.x) - 0.05);
    }
    expect(seen.size).toBe(LANE_WALLS.length);
  });
  it("every lane house has windows on every storey: its lowest shader row's sill clears the ground floor's string course", () => {
    for (const i of LANE_WALLS) {
      const h = houses[i]!;
      const ground = (STREET_LEVEL - h.top) / (h.w * h.sy);
      const rows = shaderRows(h.type, ground);
      expect(rows.length).toBeGreaterThan(0);
      const st = TOWN_GRID.storeys[h.type];
      const last = TOWN_GRID.top - st * rows[rows.length - 1]!;
      expect(last - TOWN_GRID.h[h.type] / 2).toBeGreaterThanOrEqual(ground + TOWN_GRID.ground + TOWN_GRID.gap);
      // One more storey would not fit.
      expect(last - st - TOWN_GRID.h[h.type] / 2).toBeLessThan(ground + TOWN_GRID.ground + TOWN_GRID.gap);
    }
  });
  it("leave every door and pend open from its step or the street to its head: nothing stands across one, the plinth included", () => {
    const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    const ray = new THREE.Raycaster();
    let ways = 0;
    for (const i of LANE_WALLS) {
      const h = houses[i]!;
      const m = houseMatrix(THREE, h);
      const hx = h.type === 2 ? 0.35 : 0.5;
      // The face toward the lane: local +x (face 0, along it s runs to -z) or -x (face 1, s to +z), as laneFronts finds it.
      const out = Math.sign(LANE_MID - h.x) * Math.cos(h.turn) > 0 ? 1 : -1;
      const yG = (STREET_LEVEL - h.top) / (h.w * h.sy);
      const yS = (streetUnder(h.x) - h.top) / (h.w * h.sy);
      const cols = [...TOWN_GRID.long[h.type]!].sort((a, c) => a - c);
      cols.forEach((c, bay) => {
        const kind = groundBay(h.col, h.row, bay);
        if (kind > 1) return;
        ways++;
        const [w, h0] = kind === 0 ? GROUND_OPENINGS.door : GROUND_OPENINGS.pend;
        const foot = yS + (kind === 0 ? GROUND_OPENINGS.step : 0);
        for (const f of [0.004, 0.02, 0.05, 0.5]) for (const a of [-0.4, 0, 0.4]) {
          const y = foot + f * (yG + h0 - yS);
          const from = new THREE.Vector3(out * (hx + 0.05), y, -out * (c + a * w)).applyMatrix4(m);
          const to = new THREE.Vector3(out * hx, y, -out * (c + a * w)).applyMatrix4(m);
          const dir = to.clone().sub(from);
          ray.set(from, dir.clone().normalize());
          ray.far = dir.length() - 1e-4;
          expect(ray.intersectObject(mesh).length, `house ${i} bay ${bay} at ${f}, ${a}`).toBe(0);
        }
      });
    }
    expect(ways).toBeGreaterThanOrEqual(LANE_WALLS.length);
  });
  it("the lane's ground floors: a door in every house's first bay, and pends, blocked, barred and plain windows among the rest", () => {
    const kinds = new Set<number>();
    for (const i of LANE_WALLS) {
      const { col, row } = houses[i]!;
      expect(groundBay(col, row, 0)).toBe(0);
      kinds.add(groundBay(col, row, 1));
    }
    expect([...kinds].sort()).toEqual([1, 2, 3, 4]);
  });
});
