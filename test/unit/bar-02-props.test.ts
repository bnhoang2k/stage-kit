import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { laneFaces, townLayout, type LaneFace } from "../../bars/02-letter/scene/houses.ts";
import { END_Z, LANE_PLAN, OUTLET, SLIDE, lateLetter } from "../../bars/02-letter/scene/route.ts";
import { PROPS, PROP_PICTURES, SURFACES, type Pictures } from "../../bars/02-letter/scene/surfaces.ts";
import { WIRE_MIN_PX, codeMaterial, propMaterial } from "../../bars/02-letter/scene/coded.ts";
import { newWaterLight } from "../../bars/02-letter/scene/coast.ts";
import { makeStreet } from "../../bars/02-letter/scene/street.ts";
import { KIT_BARREL_BACK, KIT_NEAR_Z, bakeNameOf, kitGroundUVs } from "../../bars/02-letter/scene/kitlane.ts";
import { AERIAL_SHARE, CAM_KEEP, WIRE_SEGS, YARD_Y, makeProps, makeRoofProps, propHash, propPlan, roofPlan, roofRods, sagging, type PropPlan, type Props, type RoofPlan, type StackAt } from "../../bars/02-letter/scene/props.ts";
import { road } from "../../bars/02-letter/scene/take.ts";

// The lane's props. Placed by a hash of the house index (never Math.random), each on the ground or a wall, none in the
// water's channel or near the letter's path, within the triangle and draw budgets, every file with its sidecar.

const ROOF: [number, number, number] = [-0.3, -2.42, -27.4];
const houses = townLayout(ROOF, OUTLET[2]).houses;
const plan = propPlan(THREE, houses);
const faces = laneFaces(THREE, houses);
const DIR = join(import.meta.dirname, "../../bars/02-letter/props");

/** Props drawn with plain materials; the bag's geometry read from its glb (its one mesh, as bag.mjs writes it). */
const pics: Pictures = { of: () => new THREE.MeshStandardMaterial(), paper: {} as Pictures["paper"], scans: [] };
const bag = (): THREE.BufferGeometry => {
  const buf = readFileSync(join(DIR, "trashbag.glb"));
  const jl = buf.readUInt32LE(12);
  const json = JSON.parse(buf.subarray(20, 20 + jl).toString()) as { accessors: { bufferView: number; count: number; type: string; componentType: number }[]; bufferViews: { byteOffset: number }[]; meshes: { primitives: { attributes: Record<string, number>; indices: number }[] }[] };
  const bin = buf.subarray(20 + jl + 8);
  const read = (i: number): Float32Array | Uint16Array => {
    const a = json.accessors[i]!;
    const n = a.type === "VEC3" ? 3 : a.type === "VEC2" ? 2 : 1;
    const C = a.componentType === 5126 ? Float32Array : Uint16Array;
    const off = bin.byteOffset + json.bufferViews[a.bufferView]!.byteOffset;
    return new C(bin.buffer.slice(off, off + a.count * n * C.BYTES_PER_ELEMENT));
  };
  const pr = json.meshes[0]!.primitives[0]!;
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(read(pr.attributes["POSITION"]!), 3));
  g.setAttribute("normal", new THREE.BufferAttribute(read(pr.attributes["NORMAL"]!), 3));
  g.setAttribute("uv", new THREE.BufferAttribute(read(pr.attributes["TEXCOORD_0"]!), 2));
  g.setIndex(new THREE.BufferAttribute(read(pr.indices), 1));
  return g;
};
const build = (p: PropPlan): Props => makeProps(THREE, p, pics, { bag: bag(), bagMaps: { map: null, normalMap: null } });
const empty: PropPlan = { ...plan, bins: [], boxes: [], lamps: [], bags: [], shoes: [], tufts: [], scatter: [] };

/** Every vertex of a set of meshes, in the world. */
function points(ms: THREE.Mesh[]): THREE.Vector3[] {
  const out: THREE.Vector3[] = [];
  for (const m of ms) {
    m.updateMatrixWorld(true);
    const p = m.geometry.getAttribute("position");
    for (let i = 0; i < p.count; i++) out.push(new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld));
  }
  return out;
}
function triangles(ms: THREE.Mesh[]): THREE.Triangle[] {
  const out: THREE.Triangle[] = [];
  for (const m of ms) {
    const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry;
    const p = g.getAttribute("position");
    for (let i = 0; i < p.count; i += 3) out.push(new THREE.Triangle(...[0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(p, i + k).applyMatrix4(m.matrixWorld)) as [THREE.Vector3, THREE.Vector3, THREE.Vector3]));
  }
  return out;
}
const all = build(plan);
const meshes = Object.values(all.meshes);

/** The ground's height under x, z: the kit's own ground at the lane's end (its model), the street's slabs before it (street.ts, no props) and
 * the closes' ground beside them (take.ts: boxes whose top is YARD_Y). */
const held = { town: newWaterLight(THREE), outlet: newWaterLight(THREE) };
const stone = (): THREE.Material => new THREE.MeshStandardMaterial({ side: THREE.DoubleSide });
const street = makeStreet(THREE, { ...pics, of: (n) => codeMaterial(THREE, SURFACES[n]!.code!) }, held, { nearZ: KIT_NEAR_Z, barrelBack: KIT_BARREL_BACK, ground: { setts: stone(), flags: stone(), kerb: stone(), uvs: kitGroundUVs } });
street.group.updateMatrixWorld(true);
const lane = readFileSync(join(DIR, "../models/lane/bake/lane.glb"));
const kit = (await new GLTFLoader().parseAsync(lane.buffer.slice(lane.byteOffset, lane.byteOffset + lane.length) as ArrayBuffer, "")).scene;
kit.updateMatrixWorld(true);
const floor: THREE.Object3D[] = street.group.children.filter((o) => o !== street.portal);
kit.traverse((o) => {
  if (!(o as THREE.Mesh).isMesh || !bakeNameOf(o).startsWith("ground/")) return;
  (o as THREE.Mesh).material = stone();
  floor.push(o);
});
const ray = new THREE.Raycaster();
function groundAt(x: number, z: number, from: number): number {
  ray.set(new THREE.Vector3(x, from, z), new THREE.Vector3(0, -1, 0));
  const hit = ray.intersectObjects(floor, false)[0];
  return Math.max(hit ? hit.point.y : -Infinity, YARD_Y);
}
/** How far off the ground a prop may stand, in town units (4.2 m each): 8 mm over it, never more. The street's level, which the plan sets them on, lies a little under
 * the kit's own stones, so they stand up to this deep in those. */
const [OVER, INTO] = [0.002, -0.0125];

/** How far the lowest point of a piece is off the ground under it. */
function offGround(ms: THREE.Mesh[]): number {
  const ps = points(ms);
  const low = ps.reduce((a, b) => (b.y < a.y ? b : a));
  return low.y - groundAt(low.x, low.z, low.y + 0.05);
}
const faceOf = (x: number, z: number): LaneFace => faces.reduce((a, f) => (Math.abs(f.x - x) + (z < f.z1 || z > f.z0 ? 9 : 0) < Math.abs(a.x - x) + (z < a.z1 || z > a.z0 ? 9 : 0) ? f : a));

describe("the lane's props: placement", () => {
  it("is a pure function of the town: the same plan twice, from a hash in [0, 1)", () => {
    expect(propPlan(THREE, houses)).toEqual(plan);
    for (let i = 0; i < 200; i++) {
      for (const s of [1, 7, 31]) {
        expect(propHash(i, s)).toBeGreaterThanOrEqual(0);
        expect(propHash(i, s)).toBeLessThan(1);
      }
    }
    const src = readFileSync(join(import.meta.dirname, "../../bars/02-letter/scene/props.ts"), "utf8");
    expect(src).not.toMatch(/Math\.random|Date\.now|new Date|performance\.now|requestAnimationFrame|setTimeout|setInterval/);
  });
  it("puts the bins, the bags and the lanterns where the plan puts them", () => {
    expect(plan.bins.map((b) => b.k)).toEqual(["B1", "B2", "B4"]);
    const at = Object.fromEntries(plan.bins.map((b) => [b.k, b.at]));
    for (const [k, x, z] of [["B1", -4.35, -28.95], ["B2", -4.21, -31.0], ["B4", -4.65, -27.55]] as const) {
      expect(Math.abs(at[k]![0] - x)).toBeLessThan(0.06);
      expect(Math.abs(at[k]![2] - z)).toBeLessThan(0.16);
    }
    const g = plan.bags.reduce((s, b) => s + b.at[2], 0) / plan.bags.length;
    expect(Math.abs(g + 30.9)).toBeLessThan(0.06);
    expect(plan.lamps.map((l) => l.k)).toEqual(["L1", "L2"]);
  });
});

describe("the lane's props: each rests on the ground or a wall", () => {
  const rests = (off: number, what: string): void => {
    expect(off, what).toBeLessThanOrEqual(OVER);
    expect(off, what).toBeGreaterThanOrEqual(INTO);
  };
  const kinds: [string, (i: number) => PropPlan, number][] = [
    ["bin", (i) => ({ ...empty, bins: [plan.bins[i]!] }), plan.bins.length],
    ["recycling box", (i) => ({ ...empty, boxes: [plan.boxes[i]!] }), plan.boxes.length],
    ["bag", (i) => ({ ...empty, bags: [plan.bags[i]!] }), plan.bags.length],
    ["shoe", (i) => ({ ...empty, shoes: [plan.shoes[i]!] }), plan.shoes.length],
    ["tuft", (i) => ({ ...empty, tufts: [plan.tufts[i]!] }), plan.tufts.length],
    ["leaf or scrap", (i) => ({ ...empty, scatter: [plan.scatter[i]!] }), plan.scatter.length],
  ];
  for (const [name, one, n] of kinds) {
    it(`every ${name} stands on the ground (${n} of them)`, () => {
      for (let i = 0; i < n; i++) {
        const p = build(one(i));
        const ms = [p.meshes.bins, p.meshes.bags, p.meshes.cards, p.meshes.plates].filter((m) => m.geometry.getAttribute("position").count > 0);
        // The plates mesh always holds the house number and the scraper: leave them out but for the shoes.
        const use = name === "shoe" ? [p.meshes.plates] : ms.filter((m) => m !== p.meshes.plates);
        const bare = build(empty).meshes.plates.geometry.getAttribute("position").count;
        if (name === "shoe") {
          // The shoe goes in first, before the number and the scraper.
          const all = points(use);
          const pts = all.slice(0, all.length - bare);
          const low = pts.reduce((a, b) => (b.y < a.y ? b : a));
          rests(low.y - groundAt(low.x, low.z, low.y + 0.05), `${name} ${i}`);
        } else rests(offGround(use), `${name} ${i}`);
      }
    });
  }
  it("the scraper stands on the ground; the lanterns and the house number on their wall, within 8 mm", () => {
    const flat = points([build(empty).meshes.plates]);
    const scraper = flat.filter((v) => Math.hypot(v.x - plan.scraper.at[0], v.z - plan.scraper.at[2]) < 0.05 && v.y < plan.scraper.at[1] + 0.05);
    const low = scraper.reduce((a, b) => (b.y < a.y ? b : a));
    rests(low.y - groundAt(low.x, low.z, low.y + 0.05), "scraper");
    const onWall = (pts: THREE.Vector3[], at: readonly number[]): void => {
      const f = faceOf(at[0]!, at[2]!);
      const out = pts.map((v) => f.out * (v.x - f.x));
      expect(Math.min(...out)).toBeGreaterThanOrEqual(-0.002);
      expect(Math.min(...out)).toBeLessThanOrEqual(0.002);
    };
    for (const l of plan.lamps) onWall(points([build({ ...empty, lamps: [l] }).meshes.lamps]), l.at);
    onWall(flat.filter((v) => Math.hypot(v.y - plan.number.at[1], v.z - plan.number.at[2]) < 0.02), plan.number.at);
  });
});

describe("the lane's props: what they keep clear of", () => {
  const tris = triangles(meshes);
  it("nothing stands in the water's channel (the gutter and 0.05 each side) between the lane's end wall and its near end", () => {
    const [left, right] = LANE_PLAN.gutter;
    const inside = points(meshes).filter((v) => v.x > left - 0.05 && v.x < right + 0.05 && v.z > END_Z && v.z < LANE_PLAN.nearZ && v.y < -8.5);
    expect(inside).toEqual([]);
  });
  it("no weed, leaf or scrap is planted in the camera's band round the gutter", () => {
    const at = [...plan.tufts.map((t) => t.at), ...plan.scatter.map((c) => c.at)];
    const keep = at.filter(([x, , z]) => {
      const band = z < END_Z + 0.2 ? CAM_KEEP.head : CAM_KEEP.lane;
      return x > band[0] && x < band[1];
    });
    expect(keep).toEqual([]);
  });
  it("the letter's path keeps 0.1 or more from every prop, from the slide on (every 0.05 s to 25 s)", () => {
    const q = new THREE.Vector3();
    let near = Infinity;
    for (let t = SLIDE; t <= 25; t += 0.05) {
      const p = new THREE.Vector3(...lateLetter(t).p);
      for (const tr of tris) {
        tr.closestPointToPoint(p, q);
        near = Math.min(near, q.distanceTo(p));
      }
    }
    expect(near).toBeGreaterThanOrEqual(0.1 + 0.33); // its centre, past half its length
  });
});

describe("the lane's props: budgets and files", () => {
  it("are five meshes (draws) under 12k triangles, and only the bins, the bags and the lanterns cast into the sun's map", () => {
    expect(meshes.length).toBe(5);
    const count = meshes.reduce((s, m) => s + (m.geometry.index ? m.geometry.index.count : m.geometry.getAttribute("position").count) / 3, 0);
    expect(count).toBeLessThan(12000);
    expect(meshes.filter((m) => m.castShadow).map((m) => m.name).sort()).toEqual(["Bin", "BinBag", "Lantern"]);
    expect(plan.tufts.length).toBeGreaterThanOrEqual(28);
  });
  it("each surface is the street's prop kind, and each file is in the props folder with a CC0 sidecar that has its bytes", () => {
    expect(SURFACES["Bin"]?.prop).toBe("solid");
    expect(SURFACES["Lantern"]?.prop).toBe("solid");
    expect(SURFACES["BinBag"]?.prop).toBe("bag");
    expect(SURFACES["Plate"]?.prop).toBe("plate");
    expect(SURFACES["Weeds"]?.prop).toBe("cards");
    expect(PROP_PICTURES).toEqual({ Weeds: "atlas", Plate: "plate" });
    for (const f of Object.values(PROPS)) {
      const side = join(DIR, f.replace(/\.[a-z]+$/, ".json"));
      expect(existsSync(join(DIR, f)), f).toBe(true);
      expect(existsSync(side), side).toBe(true);
      const j = JSON.parse(readFileSync(side, "utf8")) as Record<string, unknown>;
      expect(j["bytes"]).toBe(statSync(join(DIR, f)).size);
      expect(JSON.stringify(j)).toMatch(/CC0/);
    }
    const total = (d: string): number => readdirSync(d).reduce((s, n) => s + (statSync(join(d, n)).isDirectory() ? total(join(d, n)) : statSync(join(d, n)).size), 0);
    expect(total(DIR)).toBeLessThanOrEqual(300 * 1024);
  });
});

// Above the street. Aerials on the stacks, dishes on the upper walls, cowls on pots, and every wire a screen-space ribbon
// (never a GL line): placed by a hash of the house index, each end of each wire on a stack or a wall, clear of the letter's path.

const roof = roofPlan(THREE, houses);
const roofPics: Pictures = { of: (n) => (SURFACES[n]?.prop === "wire" ? propMaterial(THREE, "wire") : new THREE.MeshStandardMaterial()), paper: {} as Pictures["paper"], scans: [] };
const up = makeRoofProps(THREE, roof, roofPics);
const bare: RoofPlan = { ...roof, aerials: [], dishes: [], cowls: [], wires: [], lines: [], cloths: [] };
const tris = (m: THREE.Mesh): number => (m.geometry.index ? m.geometry.index.count : m.geometry.getAttribute("position").count) / 3;
/** How far p lies outside a stack's box in plan (0 inside), and its height above the cap. */
const offStack = (s: StackAt, p: readonly number[]): number => Math.hypot(Math.max(Math.abs(p[0]! - s.mid[0]) - s.half[0], 0), Math.max(Math.abs(p[2]! - s.mid[2]) - s.half[1], 0));

describe("above the street: placement", () => {
  it("is a pure function of the town: the same plan and the same rods twice; the sources use no clock and no Math.random", () => {
    expect(roofPlan(THREE, houses)).toEqual(roof);
    expect(roofRods(roofPlan(THREE, houses))).toEqual(roofRods(roof));
    for (const f of ["props.ts", "coded.ts"]) {
      const src = readFileSync(join(import.meta.dirname, "../../bars/02-letter/scene", f), "utf8");
      expect(src, f).not.toMatch(/Math\.random|Date\.now|new Date|performance\.now|requestAnimationFrame|setTimeout|setInterval/);
    }
  });
  it("puts A1 on the landing chimney, A2 on 90, none on 89 (the camera passes over its stack), and about a third of the rest", () => {
    const a = roof.aerials;
    expect(a[0]!.k).toBe("A1");
    expect(a[0]!.stack.i).toBe(-1);
    expect(a[1]!.k).toBe("A2");
    expect(a[1]!.stack.i).toBe(90);
    expect(a.some((x) => x.stack.i === 89)).toBe(false);
    expect(a.length).toBeGreaterThanOrEqual(20);
    expect(a.length).toBeLessThanOrEqual(35);
    expect(AERIAL_SHARE).toBeCloseTo(0.33);
    expect(new Set(a.map((x) => x.stack.i)).size).toBe(a.length); // one per house
    expect(roof.dishes[0]!.k).toBe("S1");
    expect(roof.dishes[0]!.i).toBe(99);
    expect(roof.dishes.length).toBeGreaterThanOrEqual(6);
    expect(roof.dishes.length).toBeLessThanOrEqual(12);
    expect(roof.wires.map((w) => w.k)).toEqual(expect.arrayContaining(["X1", "X2", "X3"]));
  });
});

describe("above the street: each piece on its stack or wall", () => {
  it("every aerial's mast stands a hand off its stack's corner, its foot below the cap and its top above it, lashed round the stack", () => {
    for (const a of roof.aerials) {
      const s = a.stack;
      const big = s.i < 0 ? 1.25 : 1;
      const mast = roofRods({ ...bare, aerials: [a] })[0]!;
      const [foot, top] = mast.pts;
      expect(offStack(s, foot!), a.k).toBeGreaterThan(0.01);
      expect(offStack(s, foot!), a.k).toBeLessThan(0.02);
      expect(foot![1], a.k).toBeLessThan(s.capTop - 0.1);
      expect(top![1], a.k).toBeGreaterThan(s.capTop + 0.1 * big);
      // The lashing loops: each corner within 3 mm of the stack's box.
      const loops = roofRods({ ...bare, aerials: [a] }).filter((r) => r.pts.length === 5);
      expect(loops.length, a.k).toBe(2);
      for (const l of loops) for (const p of l.pts) expect(offStack(s, p), a.k).toBeLessThanOrEqual(0.003);
    }
  });
  it("every dish is fixed to its wall: its plate within 3 mm of the wall and nothing of it behind the wall", () => {
    for (const d of roof.dishes) {
      const m = makeRoofProps(THREE, { ...bare, dishes: [d] }, roofPics).meshes.solids;
      const out = points([m]).map((v) => (v.x - d.at[0]) * d.out[0] + (v.z - d.at[2]) * d.out[2]);
      expect(Math.min(...out), d.k).toBeGreaterThanOrEqual(-0.0005);
      expect(Math.min(...out), d.k).toBeLessThanOrEqual(0.003);
      // On the house's own long wall: the house's middle lies behind it.
      const h = houses[d.i]!;
      expect((h.x - d.at[0]) * d.out[0] + (h.z - d.at[2]) * d.out[2], d.k).toBeLessThan(-0.3);
    }
  });
  it("every wire's two ends are on a stack's face or a lane wall (within 1 mm), and its ribbon starts and ends on their brackets", () => {
    const stacks = roof.stacks;
    for (const w of [...roof.wires, ...roof.lines]) {
      for (const [e, o] of [[w.a, w.out[0]], [w.b, w.out[1]]] as const) {
        const onStack = stacks.some((s) => offStack(s, e) < 0.001 && Math.abs(Math.abs(e[0] - s.mid[0]) - s.half[0]) + Math.abs(Math.abs(e[2] - s.mid[2]) - s.half[1]) < s.half[0] + s.half[1] && e[1] < s.capTop && e[1] > s.capTop - 0.5);
        const onWall = faces.some((f) => Math.abs(e[0] - f.x) < 0.005 && e[2] <= f.z0 + 1e-6 && e[2] >= f.z1 - 1e-6) || houses.some((h) => h.stand && Math.abs(Math.abs(e[2] - h.z) - 0.5 * h.w * h.sz) < 0.001 && Math.abs(e[0] - h.x) < 0.5 * h.w * h.sx);
        expect(onStack || onWall, `${w.k} end ${e.join(",")}`).toBe(true);
        expect(Math.hypot(...o), w.k).toBeCloseTo(1);
      }
      const r = roofRods({ ...bare, wires: [w] }).find((x) => x.pts.length === WIRE_SEGS + 1)!;
      const a = r.pts[0]!;
      const b = r.pts[WIRE_SEGS]!;
      expect(Math.hypot(a[0] - w.a[0] - w.out[0][0] * 0.012, a[1] - w.a[1], a[2] - w.a[2] - w.out[0][2] * 0.012), w.k).toBeLessThan(1e-9);
      expect(Math.hypot(b[0] - w.b[0] - w.out[1][0] * 0.012, b[1] - w.b[1], b[2] - w.b[2] - w.out[1][2] * 0.012), w.k).toBeLessThan(1e-9);
      // It hangs: no point above the higher end, the middle below the chord by its sag.
      const mid = sagging(w.a, w.b, w.sag, 2)[1]!;
      expect((w.a[1] + w.b[1]) / 2 - mid[1], w.k).toBeCloseTo(w.sag, 6);
      expect(Math.max(...r.pts.map((p) => p[1])), w.k).toBeLessThanOrEqual(Math.max(a[1], b[1]) + 1e-9);
    }
  });
});

describe("above the street: what it keeps clear of", () => {
  it("the letter's path keeps 0.1 or more from every rod and wire (its spine, 0.33 each way, every 0.05 s from 8 to 25 s)", () => {
    const segs: [THREE.Line3, number][] = [];
    for (const r of roofRods(roof)) for (let i = 0; i + 1 < r.pts.length; i++) segs.push([new THREE.Line3(new THREE.Vector3(...r.pts[i]!), new THREE.Vector3(...r.pts[i + 1]!)), r.w / 2]);
    const at = (t: number): THREE.Vector3 => new THREE.Vector3(...(t >= SLIDE ? lateLetter(t).p : road(t)));
    const q = new THREE.Vector3();
    const p = new THREE.Vector3();
    let near = Infinity;
    for (let t = 8; t <= 25; t += 0.05) {
      const c = at(t);
      const dir = at(t + 0.02).sub(at(t - 0.02));
      if (dir.lengthSq() < 1e-10) dir.set(0, 0, 1);
      dir.normalize();
      for (let k = 0; k <= 12; k++) {
        p.copy(c).addScaledVector(dir, -0.33 + (0.66 * k) / 12);
        for (const [l, hw] of segs) {
          if (Math.abs(l.start.x - p.x) > 3 && Math.abs(l.end.x - p.x) > 3) continue;
          l.closestPointToPoint(p, true, q);
          near = Math.min(near, q.distanceTo(p) - hw);
        }
      }
    }
    expect(near).toBeGreaterThanOrEqual(0.1);
  });
});

describe("above the street: budgets and primitives", () => {
  it("are two meshes (draws) of triangles, under 6k in all; no GL line or point primitive anywhere in the group", () => {
    const ms = Object.values(up.meshes);
    expect(ms.length).toBe(2);
    const n = ms.reduce((s, m) => s + tris(m), 0);
    expect(n).toBeLessThan(6000);
    up.group.traverse((o) => {
      expect((o as THREE.Line).isLine, o.name).toBeFalsy();
      expect((o as THREE.LineSegments).isLineSegments, o.name).toBeFalsy();
      expect((o as THREE.Points).isPoints, o.name).toBeFalsy();
      if ((o as THREE.Mesh).isMesh) {
        const m = o as THREE.Mesh;
        expect((m.material as THREE.MeshBasicMaterial).wireframe, o.name).toBeFalsy();
        expect((m.geometry.index ? m.geometry.index.count : m.geometry.getAttribute("position").count) % 3, o.name).toBe(0);
      }
    });
    expect(ms.filter((m) => m.castShadow)).toEqual([]);
    // Each aerial about 100 triangles of ribbon (a ribbon segment is two), each dish about 90.
    const rodTris = roofRods({ ...bare, aerials: roof.aerials }).reduce((s, r) => s + 2 * (r.pts.length - 1), 0) / roof.aerials.length;
    expect(rodTris).toBeLessThanOrEqual(110);
    expect(tris(makeRoofProps(THREE, { ...bare, dishes: [roof.dishes[1]!] }, roofPics).meshes.solids)).toBeLessThanOrEqual(100);
  });
  it("down in the lane draws only the lane's pieces (its wires, their brackets, the box on 125 and the washing), and all of it again above", () => {
    const p = makeRoofProps(THREE, roof, roofPics);
    const ys = (m: THREE.Mesh, from: number, to: number): number[] => {
      const pos = m.geometry.getAttribute("position");
      const idx = m.geometry.index;
      const out: number[] = [];
      for (let i = from; i < to; i++) out.push(pos.getY(idx ? idx.getX(i) : i));
      return out;
    };
    p.laneOnly(true);
    for (const m of Object.values(p.meshes)) {
      const n = m.geometry.index ? m.geometry.index.count : m.geometry.getAttribute("position").count;
      const r = m.geometry.drawRange;
      expect(r.start, m.name).toBeGreaterThan(0);
      expect(Math.max(...ys(m, r.start, n)), m.name).toBeLessThan(-7); // the lane's: below the string course's wires
      expect(Math.min(...ys(m, 0, r.start)), m.name).toBeGreaterThan(-7); // the roofs' and the walls' above
    }
    p.laneOnly(false);
    for (const m of Object.values(p.meshes)) expect(m.geometry.drawRange.start, m.name).toBe(0);
  });
  it("draws its wires with the wire material: at least WIRE_MIN_PX wide on screen, coverage in its alpha, no depth write", () => {
    const m = up.meshes.wires.material as THREE.MeshStandardMaterial;
    expect(SURFACES["Wire"]?.prop).toBe("wire");
    expect(m.transparent).toBe(true);
    expect(m.depthWrite).toBe(false);
    expect(WIRE_MIN_PX).toBeGreaterThanOrEqual(1.2);
    expect((m.userData["u"] as { uMinPx: { value: number } }).uMinPx.value).toBe(WIRE_MIN_PX);
    expect(up.meshes.wires.geometry.getAttribute("rodSide")).toBeTruthy();
  });
});
