import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import * as THREE from "three";
import { KIT_SURFACES, kitPictureNames, kitSlot } from "../../bars/02-letter/scene/surfaces.ts";
import { BAKE_UNITS, KIT_WATER, decodeHdrPng, mergeWorld, plateUVs } from "../../bars/02-letter/scene/kitlane.ts";
import { keepBehind } from "../../bars/02-letter/scene/street.ts";
import { LOOKS, applyLook, isLook, lookUniforms, softRain } from "../../bars/02-letter/scene/look.ts";
import { coastDay } from "../../bars/02-letter/scene/coast.ts";
import { KIT_BODIES, KIT_GROUND_UV, KIT_UPM as GROUND_UPM, kitBodyGeometry, kitGroundUVs, skyLightMap } from "../../bars/02-letter/scene/kitlane.ts";
import { LANDING_ROOF, townLayout } from "../../bars/02-letter/scene/houses.ts";
import { OUTLET } from "../../bars/02-letter/scene/route.ts";

const BAR = new URL("../../bars/02-letter/", import.meta.url);

/** The material names a .glb holds (its JSON chunk). */
function glbMaterials(path: URL): string[] {
  const b = readFileSync(path);
  const len = b.readUInt32LE(12);
  const j = JSON.parse(b.subarray(20, 20 + len).toString("utf8")) as { materials: { name: string }[] };
  return j.materials.map((m) => m.name);
}

/** A PNG of RGBA rows, every row's filter 0, as model-kit's bake writes its light pictures. */
function hdrPng(w: number, h: number, px: number[][]): ArrayBuffer {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf: Buffer): number => {
    let c = 0xffffffff;
    for (const v of buf) c = crcTable[(c ^ v) & 0xff]! ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (kind: string, data: Buffer): Buffer => {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(data.length, 0);
    head.write(kind, 4, "ascii");
    const tail = Buffer.alloc(4);
    tail.writeUInt32BE(crc(Buffer.concat([head.subarray(4), data])), 0);
    return Buffer.concat([head, data, tail]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr.set([8, 6, 0, 0, 0], 8);
  const raw: number[] = [];
  for (let y = 0; y < h; y++) {
    raw.push(0);
    for (let x = 0; x < w; x++) raw.push(...px[y * w + x]!);
  }
  const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(Buffer.from(raw))), chunk("IEND", Buffer.alloc(0))]);
  return png.buffer.slice(png.byteOffset, png.byteOffset + png.byteLength) as ArrayBuffer;
}

describe("the kit lane's slots", () => {
  it("every material of the bake the page loads has a surface, after the bake's .001 suffix is dropped", () => {
    const names = glbMaterials(new URL("models/lane/bake/lane.glb", BAR));
    // Both packs' slots: the ground's and the fronts'.
    expect([...new Set(names.map(kitSlot))].sort()).toEqual(["Ashlar", "Brass", "Brick", "Dressed", "Flags", "Glass", "Granite", "Iron", "PaintedWood", "Plastic", "Plate", "Rubber", "Setts", "TrimPaint"]);
    for (const n of names) expect(KIT_SURFACES[kitSlot(n)], n).toBeDefined();
    expect(kitSlot("Dressed.002")).toBe("Dressed");
    expect(kitSlot("Brick")).toBe("Brick");
  });
  it("every picture a slot reads is in bars/02-letter/surfaces, and each height range is its sidecar's", () => {
    for (const s of Object.values(KIT_SURFACES)) {
      for (const f of kitPictureNames(s)) expect(existsSync(new URL("surfaces/" + f, BAR)), f).toBe(true);
      if (s.maker === "paint-kit" && s.height) {
        const side = JSON.parse(readFileSync(new URL("surfaces/" + s.file + ".json", BAR), "utf8")) as { metres: number; height: { min: number; max: number } };
        expect(side.height).toEqual(s.height);
        expect(side.metres).toBe(s.metres);
      }
    }
  });
  it("each ground set's water stands inside its height range: the joints fill; in a hollow it covers the lower stones, not every crown", () => {
    for (const [slot, [level, hollow]] of Object.entries(KIT_WATER)) {
      const s = KIT_SURFACES[slot]!;
      expect(s.maker === "paint-kit" && s.ground).toBe(true);
      if (s.maker !== "paint-kit" || !s.height) throw new Error(slot);
      expect(level).toBeGreaterThan(s.height.min);
      expect(level).toBeLessThan(s.height.max);
      // A hollow that drowned every crown read as a blocky patch; it now covers the lower stones only.
      expect(hollow).toBeGreaterThan(0);
      expect(level + hollow).toBeLessThan(s.height.max);
    }
  });
});

describe("the bake's light picture", () => {
  it("decodes a PNG the bake wrote: colour times 2^(alpha - 136), top row first", async () => {
    const pic = await decodeHdrPng(hdrPng(2, 2, [[128, 64, 32, 136], [255, 0, 0, 128], [0, 0, 0, 0], [1, 2, 3, 140]]));
    expect([pic.width, pic.height]).toEqual([2, 2]);
    expect(Array.from(pic.data.subarray(0, 4))).toEqual([128, 64, 32, 1]);
    expect(pic.data[4]).toBeCloseTo(255 / 256, 6);
    expect(Array.from(pic.data.subarray(8, 11))).toEqual([0, 0, 0]);
    expect(Array.from(pic.data.subarray(12, 15))).toEqual([16, 32, 48]);
  });
  it("refuses a PNG that is not 8-bit RGBA", async () => {
    const bad = new Uint8Array(hdrPng(1, 1, [[0, 0, 0, 0]]));
    bad[8 + 8 + 9] = 2; // the colour type: RGB
    await expect(decodeHdrPng(bad.buffer)).rejects.toThrow("not 8-bit RGBA");
  });
  it("the light map is texel x colour x strength x pi (the bake's setLights), as half floats", () => {
    const pic = { width: 1, height: 1, data: new Float32Array([0.5, 0.25, 1, 1]) };
    const out = skyLightMap(THREE, pic, { sky: 0.2, skyColor: [1, 0.5, 2] });
    const v = Array.from(out).map((h) => THREE.DataUtils.fromHalfFloat(h));
    expect(BAKE_UNITS).toBe(Math.PI);
    expect(v[0]).toBeCloseTo(0.5 * 0.2 * Math.PI, 3);
    expect(v[1]).toBeCloseTo(0.25 * 0.5 * 0.2 * Math.PI, 3);
    expect(v[2]).toBeCloseTo(2 * 0.2 * Math.PI, 2);
    expect(v[3]).toBe(1);
  });
});

describe("the kit lane's geometry", () => {
  it("the nameplate's lane face shows the name (u along +z, v 0.5 to 1); its other faces the white patch", () => {
    const g = new THREE.BoxGeometry(0.01, 0.2, 0.75).translate(-1.88, -8.4, -31);
    const p = g.getAttribute("position");
    const n = g.getAttribute("normal");
    const uv = plateUVs(p.array, n.array, p.count);
    for (let i = 0; i < p.count; i++) {
      if (n.getX(i) < -0.5) {
        expect(uv[i * 2]).toBeCloseTo((p.getZ(i) + 31 + 0.375) / 0.75, 5);
        expect(uv[i * 2 + 1]).toBeCloseTo(0.5 + (0.5 * (p.getY(i) + 8.4 + 0.1)) / 0.2, 5);
      } else expect([uv[i * 2], uv[i * 2 + 1]]).toEqual([0.0625, 0.25]);
    }
  });
  it("merging keeps every corner and offsets each part's index", () => {
    const a = new THREE.BoxGeometry(1, 1, 1);
    const b = new THREE.BoxGeometry(1, 1, 1).translate(3, 0, 0);
    for (const g of [a, b]) g.setAttribute("uv1", g.getAttribute("uv").clone());
    const m = mergeWorld(THREE, [a, b], true);
    expect(m.getAttribute("position").count).toBe(48);
    expect(m.index!.count).toBe(72);
    expect(m.index!.getX(36)).toBe(a.index!.getX(0) + 24);
    expect(m.getAttribute("position").getX(m.index!.getX(36))).toBeCloseTo(b.getAttribute("position").getX(b.index!.getX(0)), 6);
    expect(m.getAttribute("uv1")).toBeDefined();
    expect(mergeWorld(THREE, [a], false).getAttribute("uv1")).toBeUndefined();
  });
  it("the code pipe keeps only what lies behind the kit barrel's back", () => {
    const g = new THREE.PlaneGeometry(1, 2, 1, 8).rotateX(-Math.PI / 2); // z from -1 to 1
    keepBehind(g, 0.25);
    const p = g.getAttribute("position");
    const idx = g.index!;
    expect(idx.count).toBeGreaterThan(0);
    expect(idx.count).toBeLessThan(8 * 6);
    for (let i = 0; i < idx.count; i += 3) expect(Math.min(p.getZ(idx.getX(i)), p.getZ(idx.getX(i + 1)), p.getZ(idx.getX(i + 2)))).toBeLessThanOrEqual(0.25);
  });
});

describe("the two looks", () => {
  it("are `real` and `kit-sun`, and no other name is a look", () => {
    expect(Object.keys(LOOKS).sort()).toEqual(["kit-sun", "real"]);
    for (const s of ["real", "kit-sun"]) expect(isLook(s)).toBe(true);
    for (const s of ["", "kit-", "kit", "L1", "sun", "toString", null, undefined]) expect(isLook(s)).toBe(false);
  });
  it("each draws the town, the lane and the coast in one way of its own: `kit-sun` its sun break, `real` its own sky and light", () => {
    expect(LOOKS["kit-sun"].kitSun).toBeDefined();
    expect(LOOKS["kit-sun"].real).toBeUndefined();
    expect(LOOKS.real.real).toBeDefined();
    expect(LOOKS.real.kitSun).toBeUndefined();
  });
  it("their mirror starts off (no mirror until the mirror pass draws one)", () => {
    for (const name of ["real", "kit-sun"] as const) {
      const u = lookUniforms(THREE, LOOKS[name], -8.92);
      expect(u.uLkReflK.value.w).toBe(0);
      expect(u.uLkRaw.value).toBe(0);
      expect(u.uLkRefl.value).toBeNull();
    }
  });
  it("a streak of rain is never thinner than a real drop's blur: 2.40 pixels under the sun break, 1.70 in the storm; near the lens it fades", () => {
    const vs = (storm: boolean): string => (softRain(THREE, LOOKS["kit-sun"].kitSun!.rain, lookUniforms(THREE, LOOKS["kit-sun"], -8.92), storm).mesh.material as THREE.ShaderMaterial).vertexShader;
    expect(vs(false)).toContain("float wd=max(wpx,2.40)+coc;");
    expect(vs(true)).toContain("float wd=max(wpx,1.70)+coc;");
    expect(vs(false)).toContain("smoothstep(.3,1.2,z)");
    expect(vs(true)).toContain("smoothstep(.7,2.4,z)");
  });
});

describe("the kit ground on the rest of the lane", () => {
  it("gives a slab the kit setts' own metre UVs, so the pattern runs on from the kit ground", () => {
    const g = new THREE.BoxGeometry(1, 0.2, 2);
    const at = [-3.7, -8.9, -20] as const;
    kitGroundUVs(g, at);
    const p = g.getAttribute("position");
    const n = g.getAttribute("normal");
    const uv = g.getAttribute("uv");
    for (let i = 0; i < p.count; i++) {
      const [x, y, z] = [p.getX(i) + at[0], p.getY(i) + at[1], p.getZ(i) + at[2]];
      expect(uv.getX(i)).toBeCloseTo(-z / GROUND_UPM + KIT_GROUND_UV.u0, 4);
      // A top or bottom face reads x; an upright face reads its height.
      expect(uv.getY(i)).toBeCloseTo(-(Math.abs(n.getY(i)) > 0.5 ? x : y) / GROUND_UPM + KIT_GROUND_UV.v0, 4);
    }
    // The fit measured on the bake's setts: a metre along the lane is one unit of u.
    expect(KIT_GROUND_UV.k).toBeCloseTo(-4.2289, 3);
  });
});

describe("the sun break past the lane (the culvert and the coast)", () => {
  it("changes only the coast's first moment", () => {
    const sun = LOOKS["kit-sun"].kitSun!.coast;
    const day = coastDay(sun);
    const plain = coastDay({});
    expect(day[0]).toMatchObject(sun);
    expect(day[0]!.near).toBe(plain[0]!.near);
    expect(day.slice(1)).toEqual(plain.slice(1));
  });
  it("lights the letter's paper from the culvert's far opening and through the sheet", () => {
    const scene = new THREE.Scene();
    const sky = new THREE.Mesh(new THREE.SphereGeometry(1), new THREE.ShaderMaterial({ fragmentShader: "void main(){vec3 c=vec3(0.);gl_FragColor = vec4(c, 1.0);}" }));
    const letter = new THREE.Group();
    const paper = new THREE.MeshStandardMaterial({ map: new THREE.Texture() });
    const wall = new THREE.MeshStandardMaterial();
    letter.add(new THREE.Mesh(new THREE.PlaneGeometry(1, 1), paper));
    scene.add(letter, new THREE.Mesh(new THREE.PlaneGeometry(1, 1), wall));
    applyLook(THREE, scene, sky, lookUniforms(THREE, LOOKS["kit-sun"], 0), [], letter);
    const compiled = (m: THREE.MeshStandardMaterial): string => {
      const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
      m.onBeforeCompile(sh as never, undefined as never);
      return sh.fragmentShader;
    };
    const clear = "totalEmissiveRadiance=vec3(0.)";
    expect(compiled(paper)).toContain(clear);
    for (const code of ["uLkPipe*(", "directionalLights[0].color*max(dot(-normal"]) {
      expect(compiled(paper), code).toContain(code);
      expect(compiled(wall), code).not.toContain(code);
      // After the line that clears the paper's own glow, or that would wipe it out.
      expect(compiled(paper).indexOf(code), code).toBeGreaterThan(compiled(paper).indexOf(clear));
    }
  });
});

describe("bar 02 kit lane: a front-only piece's house body", () => {
  it("fills the box it is given, its bricks laid in metres", () => {
    const g = kitBodyGeometry(THREE, [-1.74, -8.91, -32.37], [-0.08, -7.59, -30.58]);
    g.computeBoundingBox();
    const b = g.boundingBox!;
    expect([b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z].map((v) => +v.toFixed(4))).toEqual([-1.74, -8.91, -32.37, -0.08, -7.59, -30.58]);
    // The end wall toward the camera (+z) reads x across and y up, in metres.
    const p = g.getAttribute("position");
    const n = g.getAttribute("normal");
    const uv = g.getAttribute("uv");
    let seen = 0;
    for (let i = 0; i < p.count; i++) {
      if (n.getZ(i) < 0.5) continue;
      expect(uv.getX(i)).toBeCloseTo(p.getX(i) / GROUND_UPM, 5);
      expect(uv.getY(i)).toBeCloseTo(p.getY(i) / GROUND_UPM, 5);
      seen++;
    }
    expect(seen).toBe(4);
  });
  it("stands only for house 125, whose kit piece is the right-hand front", () => {
    expect([...KIT_BODIES]).toEqual([[125, "front_right"]]);
    const h = townLayout(LANDING_ROOF, OUTLET[2]).houses[125]!;
    // Its back is the code house's back: behind the front's back plane (about -1.73), on the side away from the lane.
    expect(h.x + 0.5 * h.w * h.sx).toBeGreaterThan(-1.73);
  });
});
