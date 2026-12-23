import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, statSync } from "node:fs";
import * as THREE from "three";
import { COAST_GROUND, KIT_COAST_SURFACES, kitCoastPictureNames, kitSlot } from "../../bars/02-letter/scene/surfaces.ts";
import {
  BLADE_RULES,
  COAST_UPM,
  GRASS_TUFT,
  HOUSE_PLAN,
  KIT_COAST_DIR,
  KIT_COAST_FILES,
  RUSH_TUFT,
  SEA_BODY,
  TREE_RULES,
  TREE_VIEW,
  GRASS_TIERS,
  treeSight,
  CARD_SHADOW,
  HEIGHT_AREA,
  cardDepth,
  cardMaterial,
  heightMap,
  shoreGround,
  gradeCoast,
  gradeShare,
  placeBlades,
  placeTrees,
  rasterBank,
  tuftGeometry,
  type BankGrid,
  type CoastGrade,
} from "../../bars/02-letter/scene/kitcoast.ts";
import { LOOKS } from "../../bars/02-letter/scene/look.ts";
import { ground } from "../../bars/02-letter/scene/coast.ts";
import { DOOR, LANE_X, SEA_Y } from "../../bars/02-letter/scene/route.ts";

const BAR = new URL("../../bars/02-letter/", import.meta.url);

type Glb = {
  scenes: { nodes: number[] }[];
  nodes: { name: string; mesh?: number; children?: number[]; translation?: [number, number, number] }[];
  meshes: { primitives: { material: number; attributes: { POSITION: number } }[] }[];
  accessors: { min: number[]; max: number[] }[];
  materials: { name: string }[];
};
/** The material names a .glb holds (its JSON chunk). */
function glbJson(path: URL): { materials: { name: string }[] } {
  const b = readFileSync(path);
  const len = b.readUInt32LE(12);
  return JSON.parse(b.subarray(20, 20 + len).toString("utf8")) as { materials: { name: string }[] };
}

// The sizes of the five card copies, as makeKitCoast measures them (models/coast/trees/README.md, in units at k = 1).
const PIECES = [
  { half: 3.45 * COAST_UPM, top: 5.0 * COAST_UPM },
  { half: 3.3 * COAST_UPM, top: 5.0 * COAST_UPM },
  { half: 2.4 * COAST_UPM, top: 4.2 * COAST_UPM },
  { half: 1.6 * COAST_UPM, top: 3.87 * COAST_UPM },
  { half: 1.7 * COAST_UPM, top: 3.87 * COAST_UPM },
];

describe("the kit coast's slots and pictures", () => {
  it("every material of both coast packs has a surface", () => {
    for (const f of [KIT_COAST_FILES.cottage, KIT_COAST_FILES.bank]) {
      const names = glbJson(new URL(KIT_COAST_DIR + f, BAR)).materials.map((m) => m.name);
      expect(names.length, f).toBeGreaterThan(4);
      for (const n of names) expect(KIT_COAST_SURFACES[kitSlot(n)], f + " " + n).toBeDefined();
    }
  });
  it("every picture a coast slot reads is in bars/02-letter/surfaces, at its sidecar's size", () => {
    for (const s of Object.values(KIT_COAST_SURFACES)) {
      for (const f of kitCoastPictureNames(s)) expect(existsSync(new URL("surfaces/" + f, BAR)), f).toBe(true);
      if (s.maker === "paint-kit") {
        const side = JSON.parse(readFileSync(new URL("surfaces/" + s.file + ".json", BAR), "utf8")) as { metres: number };
        expect(side.metres, s.file).toBe(s.metres);
      }
    }
    // The three new swatches are there, each with its height picture beside it.
    for (const n of ["rubble", "slate", "stone"]) expect(existsSync(new URL("surfaces/" + n + "_height.png", BAR)), n).toBe(true);
  });
  it("the ground scan has its files and a sidecar that names its source and says CC0", () => {
    for (const f of Object.values(COAST_GROUND.files)) expect(statSync(new URL("surfaces/scan/" + f, BAR)).size, f).toBeGreaterThan(1000);
    const side = JSON.parse(readFileSync(new URL("surfaces/scan/grass.json", BAR), "utf8")) as Record<string, unknown>;
    expect(side["licence"]).toBe("CC0");
    expect(side["polyhaven_id"]).toBe(COAST_GROUND.id);
    expect(side["page"]).toBe("https://polyhaven.com/a/" + COAST_GROUND.id);
    expect(side["metres"]).toBe(COAST_GROUND.metres);
    expect(side["files"]).toEqual(COAST_GROUND.files);
    expect(side["linear_mean"]).toEqual([...COAST_GROUND.mean]);
    for (const u of Object.values(side["source_files"] as Record<string, string>)) expect(u).toMatch(/^https:\/\/dl\.polyhaven\.org\//);
  });
});

describe("the look switch", () => {
  it("only the sun break and the real look carry the kit coast, and only the sun break its grade", () => {
    const coast = ["kit-sun", "real"];
    for (const [name, p] of Object.entries(LOOKS)) {
      expect(!!p.kitCoast, name).toBe(coast.includes(name));
      expect(!!p.coastGrade, name).toBe(name === "kit-sun");
    }
  });
  it("the grade is whole up to its fade, none from its end (the sunset keeps its light), and linear between", () => {
    const g = LOOKS["kit-sun"].coastGrade! as CoastGrade;
    expect(g.fade[1]).toBeLessThanOrEqual(30);
    expect(gradeShare(g, 25)).toBe(1);
    expect(gradeShare(g, g.fade[0])).toBe(1);
    expect(gradeShare(g, (g.fade[0] + g.fade[1]) / 2)).toBeCloseTo(0.5, 9);
    expect(gradeShare(g, g.fade[1])).toBe(0);
    expect(gradeShare(g, 40)).toBe(0);
  });
});

describe("the trees' places", () => {
  const spots = placeTrees(PIECES);
  it("are the same on every load (a fixed seed), and as many as the rules ask", () => {
    expect(placeTrees(PIECES)).toEqual(spots);
    expect(spots.length).toBe(TREE_RULES.n);
    expect(new Set(spots.map((s) => s.piece)).size).toBeGreaterThan(2);
  });
  it("keep every crown off the water and off the cottage, and the trunks apart", () => {
    for (const s of spots) {
      const off = Math.abs(s.x - LANE_X);
      const h = PIECES[s.piece]!.half * s.k;
      expect(off - h, "crown over the water").toBeGreaterThanOrEqual(TREE_RULES.waterline);
      const dx = Math.max(HOUSE_PLAN.x0 - s.x, 0, s.x - HOUSE_PLAN.x1);
      const dz = Math.max(HOUSE_PLAN.z0 - s.z, 0, s.z - HOUSE_PLAN.z1);
      expect(Math.hypot(dx, dz), "crown on the cottage").toBeGreaterThanOrEqual(h);
      // The door faces the sea (-z); every tree stands inland of it.
      expect(s.z).toBeGreaterThan(DOOR.z);
      expect(s.y).toBe(ground(s.x, s.z));
      expect(s.near).toBe(off < TREE_RULES.near);
    }
    for (let i = 0; i < spots.length; i++)
      for (let j = i + 1; j < spots.length; j++) {
        const [a, b] = [spots[i]!, spots[j]!];
        expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(0.5 * (PIECES[a.piece]!.half * a.k + PIECES[b.piece]!.half * b.k));
      }
  });
  it("stand on both banks, near ones too (their shade may cross the brook now)", () => {
    const west = spots.filter((s) => s.x < LANE_X);
    const east = spots.filter((s) => s.x > LANE_X);
    expect(west.length).toBeGreaterThan(5);
    expect(east.length).toBeGreaterThan(5);
    expect(east.some((s) => s.near)).toBe(true);
  });
  it("the cut: a copy the camera never has in frame is known, and one beside the brook is seen up close", () => {
    const sights = spots.map((s) => treeSight(s, PIECES[s.piece]!));
    expect(sights.map((v) => v.seen)).toEqual(spots.map((s) => treeSight(s, PIECES[s.piece]!).seen));
    const nearBrook = spots.filter((s, i) => Math.abs(s.x - LANE_X) < 9 && sights[i]!.seen);
    expect(nearBrook.length).toBeGreaterThan(2);
    spots.forEach((s, i) => {
      if (Math.abs(s.x - LANE_X) < 9) expect(sights[i]!.nearest, "a tree by the brook").toBeLessThan(TREE_VIEW.near);
    });
    // Far out to the west, beside or behind the camera the whole way: never in frame. In front of the boat at 26 s: in frame, close.
    expect(treeSight({ piece: 3, x: LANE_X - 60, y: -10, z: -60, yaw: 0, k: 1, near: false }, PIECES[3]!).seen).toBe(false);
    const ahead = treeSight({ piece: 3, x: LANE_X + 4, y: -10, z: -50, yaw: 0, k: 1, near: true }, PIECES[3]!);
    expect(ahead.seen).toBe(true);
    expect(ahead.nearest).toBeLessThan(6);
    expect(sights.filter((v) => v.seen).length).toBeGreaterThan(20);
  });
  it("cast soft clumps: the shadow caster reads the leaves coarser and does its own cut (three sets the card's own on it)", () => {
    const d = cardDepth(THREE);
    const sh = { fragmentShader: "#include <map_fragment>\n#include <alphatest_fragment>", vertexShader: "", uniforms: {} } as unknown as THREE.WebGLProgramParametersWithUniforms;
    d.onBeforeCompile(sh, {} as THREE.WebGLRenderer);
    expect(sh.fragmentShader).toContain(`texture2D( map, vMapUv, ${CARD_SHADOW.bias.toFixed(2)} )`);
    expect(sh.fragmentShader).toContain(`< ${CARD_SHADOW.cut.toFixed(2)} ) discard`);
    expect(sh.fragmentShader).not.toContain("#include <alphatest_fragment>");
    expect(d.side).toBe(THREE.DoubleSide);
  });
});

describe("the light's contact and the quay's foot", () => {
  it("the height map is the land where nothing stands, and a triangle's height where one does", () => {
    const flat = (): number => -10;
    const tri = new Float32Array([0, -8, -60, 2, -8, -60, 0, -8, -58]);
    const m = heightMap([tri], flat);
    const at = (x: number, z: number): number => m.h[Math.floor((z - m.z0) / m.cell) * m.nx + Math.floor((x - m.x0) / m.cell)]!;
    expect(at(0.3, -59.7)).toBeCloseTo(-8, 5);
    expect(at(1.9, -58.1)).toBe(-10); // outside the triangle's slant edge
    expect(at(10, -50)).toBe(-10);
    expect(m.nx * m.cell).toBeGreaterThanOrEqual(HEIGHT_AREA.x[1] - HEIGHT_AREA.x[0]);
    // A triangle smaller than a cell still marks its cell with its top.
    const speck = new Float32Array([5.01, -9, -50.01, 5.02, -9, -50.01, 5.01, -8.5, -50.02]);
    const k = heightMap([speck], flat);
    expect(k.h[Math.floor((-50.01 - k.z0) / k.cell) * k.nx + Math.floor((5.01 - k.x0) / k.cell)]).toBeCloseTo(-8.5, 5);
  });
  it("the quay's foot is the bank pack's rubble toe: wet stones along the quay's sea faces, their tops 8 to 18 cm over the still water, none on the letter's way up", () => {
    const g = glbJson(new URL(KIT_COAST_DIR + KIT_COAST_FILES.bank, BAR)) as unknown as Glb;
    const root = g.scenes[0]!.nodes.map((i) => g.nodes[i]!).find((n) => n.name === "QuayToe");
    expect(root, "the pack's QuayToe piece").toBeDefined();
    const [tx, , tz] = root!.translation ?? [0, 0, 0];
    const kids = (root!.children ?? []).map((i) => g.nodes[i]!);
    expect(kids.length).toBeGreaterThanOrEqual(10);
    for (const k of kids) {
      const prim = g.meshes[k.mesh!]!.primitives[0]!;
      expect(kitSlot(g.materials[prim.material]!.name), k.name).toBe("BrookStone");
      const a = g.accessors[prim.attributes.POSITION]!;
      const [x0, y0, z0, x1, y1, z1] = [a.min[0]! + tx, a.min[1]!, a.min[2]! + tz, a.max[0]! + tx, a.max[1]!, a.max[2]! + tz];
      // Tops just over the swell showed only as wet slabs and points; each stands 0.18 to 0.42 units (8 to
      // 18 cm) over the still water, under the doorstep (SILL, 0.35 over it) near the door's line.
      expect(y1 - SEA_Y, k.name + " top over the water").toBeGreaterThan(0.17);
      expect(y1 - SEA_Y, k.name + " top under 18 cm over the water").toBeLessThan(0.43);
      expect(y0, k.name + " bedded under the water").toBeLessThan(SEA_Y - 0.5);
      // At the quay's sea face (z -82.6) or one of its ends (x 0.4, 15.6), outside its plan.
      expect(z1 < -82.5 || x1 < 0.45 || x0 > 15.55, k.name + " outside the quay").toBe(true);
      // The letter climbs out of the sea at x 3.3 to 5 (route.ts lateLetter, 34.5 to 36 s).
      if (z1 < -82.5) expect(x1 < 3.1 || x0 > 5.6, k.name + " on the letter's way").toBe(true);
    }
  });
  it("the shore wanders only on the beach; the brook's banks keep the code's land", () => {
    for (let z = -69.5; z < -41; z += 1.7) for (let x = -12; x < 8; x += 0.9) expect(shoreGround(x, z)).toBe(ground(x, z));
    const line = [];
    for (let x = 16; x < 40; x += 0.5) {
      let z = -70;
      while (shoreGround(x, z) > SEA_Y && z > -100) z -= 0.05;
      line.push(z);
    }
    expect(Math.max(...line) - Math.min(...line), "the waterline's wander along the beach").toBeGreaterThan(1);
  });
  it("the sea's body under the look replaces the code's, which is still there to replace", () => {
    const coded = readFileSync(new URL("scene/coded.ts", BAR), "utf8");
    expect(coded).toContain(SEA_BODY.code);
    expect(SEA_BODY.look).not.toBe(SEA_BODY.code);
  });
});

/** A grid with nothing on it. */
const emptyGrid = (): BankGrid => rasterBank([], []);

describe("the grass and rushes", () => {
  it("rasterBank gives a triangle's height at each cell centre inside it, and marks what blocks", () => {
    const x = LANE_X + 3;
    const z = -50;
    const tri = new Float32Array([x, -9, z, x + 1, -9, z, x, -8, z + 1]);
    const g = rasterBank([tri], [new Float32Array([x - 2, -10, z, x - 1, -10, z, x - 2, -10, z + 1])]);
    const cell = (px: number, pz: number): number => Math.floor((pz - g.z0) / g.cell) * g.nx + Math.floor((px - g.x0) / g.cell);
    const c = cell(x + 0.1, z + 0.5);
    const cz = g.z0 + (Math.floor((z + 0.5 - g.z0) / g.cell) + 0.5) * g.cell;
    expect(g.top[c]).toBeCloseTo(-9 + (cz - z), 4);
    expect(g.top[cell(x + 0.9, z + 0.9)]).toBe(-Infinity);
    expect(g.block[cell(x - 1.9, z + 0.1)]).toBe(1);
    expect(g.block[cell(x + 0.1, z + 0.1)]).toBe(0);
  });
  it("are placed the same on every load, the counts the rules ask", () => {
    for (const kind of ["grass", "rush"] as const) {
      const a = placeBlades(kind, emptyGrid());
      expect(Array.from(placeBlades(kind, emptyGrid()))).toEqual(Array.from(a));
      expect(placeBlades(kind, emptyGrid(), ground, 1).length / 6).toBe(BLADE_RULES[kind].n);
    }
    expect(placeBlades("rush", emptyGrid()).length / 6).toBe(BLADE_RULES.rush.n);
  });
  it("the cut thins only the grass the camera never comes near, and moves no tuft nearer in", () => {
    const off = (a: Float32Array, i: number): number => Math.abs(a[i * 6]! - LANE_X);
    const split = (a: Float32Array): { near: number[]; far: number } => {
      const near: number[] = [];
      let far = 0;
      for (let i = 0; i < a.length / 6; i++) {
        if (off(a, i) < BLADE_RULES.grass.thin.from) near.push(...a.subarray(i * 6, i * 6 + 6));
        else far++;
      }
      return { near, far };
    };
    const before = split(placeBlades("grass", emptyGrid(), ground, 1));
    const after = split(placeBlades("grass", emptyGrid()));
    expect(after.near).toEqual(before.near);
    expect(after.far / before.far).toBeGreaterThan(BLADE_RULES.grass.thin.keep - 0.05);
    expect(after.far / before.far).toBeLessThan(BLADE_RULES.grass.thin.keep + 0.05);
  });
  it("the grass's tuft is lighter the farther it stands from the camera's path, and every distance has one", () => {
    const per = GRASS_TIERS.map((t) => tuftGeometry(THREE, t.tuft).index!.count / 3);
    expect(per[0]).toBe(tuftGeometry(THREE, GRASS_TUFT).index!.count / 3);
    for (let i = 1; i < per.length; i++) expect(per[i]!).toBeLessThan(per[i - 1]!);
    for (let i = 1; i < GRASS_TIERS.length; i++) expect(GRASS_TIERS[i]!.to).toBeGreaterThan(GRASS_TIERS[i - 1]!.to);
    expect(GRASS_TIERS.at(-1)!.to).toBe(Infinity);
    expect(GRASS_TIERS[0]!.to).toBeGreaterThan(BLADE_RULES.grass.off[0] + 0.8);
  });
  it("grass is densest at the water's edge and thins to none with distance from the camera's path, never in the water", () => {
    const a = placeBlades("grass", emptyGrid());
    let near = 0;
    let far = 0;
    for (let i = 0; i < a.length; i += 6) {
      const off = Math.abs(a[i]! - LANE_X);
      expect(off).toBeGreaterThanOrEqual(BLADE_RULES.grass.off[0]);
      expect(off).toBeLessThanOrEqual(BLADE_RULES.grass.off[1]);
      expect(ground(a[i]!, a[i + 2]!)).toBeGreaterThanOrEqual(SEA_Y + 0.02);
      if (off < 4) near++;
      else if (off > 7) far++;
    }
    expect(near).toBeGreaterThan(4 * far);
  });
  it("no tuft stands on a stone or mud, and a tuft on the turf stands on the turf", () => {
    const x0 = LANE_X + 2.4;
    const block = new Float32Array([x0, -10, -60, x0 + 3, -10, -60, x0, -10, -45]);
    const turf = new Float32Array([LANE_X - 6, -9, -60, LANE_X - 2.4, -9, -60, LANE_X - 6, -9, -45]);
    const g = rasterBank([turf], [block]);
    const a = placeBlades("grass", g);
    for (let i = 0; i < a.length; i += 6) {
      const [x, y, z] = [a[i]!, a[i + 1]!, a[i + 2]!];
      const inBlock = x >= x0 + 0.05 && z <= -45.1 && z >= -59.9 && (x - x0) / 3 + (z + 60) / 15 <= 0.95;
      expect(inBlock, `${x} ${z}`).toBe(false);
      const onTurf = x >= LANE_X - 5.95 && z >= -59.95 && (x - (LANE_X - 6)) / 3.6 + (z + 60) / 15 <= 0.95;
      if (onTurf) expect(y).toBeCloseTo(Math.max(-9, ground(x, z)) - 0.02, 3);
    }
  });
  it("a tuft is blades from one root to a point, lit from above", () => {
    for (const t of [GRASS_TUFT, RUSH_TUFT]) {
      const g = tuftGeometry(THREE, t);
      expect(g.index!.count / 3).toBe(t.blades * (2 * (t.segs - 1) + 1));
      const p = g.getAttribute("position");
      const n = g.getAttribute("normal");
      let lo = Infinity;
      for (let i = 0; i < p.count; i++) {
        lo = Math.min(lo, p.getY(i));
        expect(n.getY(i)).toBeGreaterThan(0.8);
      }
      expect(lo).toBe(0);
      expect(g.getAttribute("color").count).toBe(p.count);
    }
  });
});

describe("the page's material rules", () => {
  it("the cards keep one normal on both faces and the full anisotropy (trees/README.md)", () => {
    const m = new THREE.MeshStandardMaterial({ map: new THREE.Texture(), alphaTest: 0.5 });
    cardMaterial(THREE, m, 16);
    expect(m.side).toBe(THREE.DoubleSide);
    expect(m.alphaTest).toBe(0.5);
    expect(m.map!.anisotropy).toBe(16);
    const sh = { fragmentShader: "a\n#include <normal_fragment_begin>\nb", vertexShader: "", uniforms: {} } as unknown as THREE.WebGLProgramParametersWithUniforms;
    m.onBeforeCompile(sh, {} as THREE.WebGLRenderer);
    expect(sh.fragmentShader).toContain("float faceDirection = 1.0; vec3 normal = normalize( vNormal );");
    expect(sh.fragmentShader).not.toContain("#include <normal_fragment_begin>");
  });
  it("the grade patches every lit surface and the sky, after its fog, and leaves the gap under the door alone", () => {
    const scene = new THREE.Scene();
    const lit = new THREE.MeshStandardMaterial();
    const gap = new THREE.MeshBasicMaterial({ blending: THREE.NoBlending, transparent: true, opacity: 0 });
    const sky = new THREE.ShaderMaterial({ fragmentShader: "void main(){ vec3 c = vec3(1.); gl_FragColor = vec4(c, 1.0); }" });
    for (const m of [lit, gap, sky]) scene.add(new THREE.Mesh(new THREE.PlaneGeometry(), m));
    const gapKey = gap.customProgramCacheKey();
    const g = LOOKS["kit-sun"].coastGrade! as CoastGrade;
    const u = gradeCoast(THREE, scene, g);
    expect(u.uKcK.value).toBe(1);
    expect(gap.customProgramCacheKey()).toBe(gapKey);
    expect(sky.fragmentShader).toContain("gl_FragColor = vec4(kcGrade(c), 1.0);");
    expect(sky.uniforms["uKcK"]).toBe(u.uKcK);
    const sh = { fragmentShader: "#include <common>\nvoid main(){\n#include <fog_fragment>\n}", vertexShader: "", uniforms: {} } as unknown as THREE.WebGLProgramParametersWithUniforms;
    lit.onBeforeCompile(sh, {} as THREE.WebGLRenderer);
    expect(sh.fragmentShader.indexOf("kcGrade(gl_FragColor.rgb)")).toBeGreaterThan(sh.fragmentShader.indexOf("#include <fog_fragment>"));
    // At share 0 the grade is mix(c, graded, 0): the colour as it was.
    expect(sh.fragmentShader).toContain("return mix(c0,c,uKcK);");
  });
});
