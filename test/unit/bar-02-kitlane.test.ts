import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import * as THREE from "three";
import { KIT_SURFACES, kitPictureNames, kitSlot } from "../../bars/02-letter/scene/surfaces.ts";
import { BAKE_UNITS, KIT_WATER, decodeHdrPng, kitLanternAt, lightMapData, lightMapSum, mergeWorld, plateUVs } from "../../bars/02-letter/scene/kitlane.ts";
import { keepBehind } from "../../bars/02-letter/scene/street.ts";
import { LOOKS, applyLook, isLook, lookUniforms, softRain } from "../../bars/02-letter/scene/look.ts";
import { coastDay } from "../../bars/02-letter/scene/coast.ts";
import { KIT_BODIES, KIT_GROUND_UV, KIT_UPM as GROUND_UPM, kitBodyGeometry, kitGroundUVs } from "../../bars/02-letter/scene/kitlane.ts";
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
  it("every material of both committed packs has a surface, after the bake's .001 suffix is dropped", () => {
    const names = [...glbMaterials(new URL("models/lane/lane_ground.glb", BAR)), ...glbMaterials(new URL("models/lane/lane_fronts.glb", BAR))];
    expect(names.length).toBeGreaterThan(5);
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
    const out = lightMapData(THREE, pic, 0.2, [1, 0.5, 2]);
    const v = Array.from(out).map((h) => THREE.DataUtils.fromHalfFloat(h));
    expect(BAKE_UNITS).toBe(Math.PI);
    expect(v[0]).toBeCloseTo(0.5 * 0.2 * Math.PI, 3);
    expect(v[1]).toBeCloseTo(0.25 * 0.5 * 0.2 * Math.PI, 3);
    expect(v[2]).toBeCloseTo(2 * 0.2 * Math.PI, 2);
    expect(v[3]).toBe(1);
  });
  it("two layers sum (the sky and the lit lantern), each at its own colour and strength", () => {
    const a = { width: 1, height: 1, data: new Float32Array([0.5, 0.25, 1, 1]) };
    const b = { width: 1, height: 1, data: new Float32Array([0.1, 0.2, 0.3, 1]) };
    const out = lightMapSum(THREE, [
      { pic: a, strength: 0.2, color: [1, 1, 1] },
      { pic: b, strength: 10, color: [1, 0.5, 0.25] },
    ]);
    const v = Array.from(out).map((h) => THREE.DataUtils.fromHalfFloat(h));
    expect(v[0]).toBeCloseTo((0.5 * 0.2 + 0.1 * 10) * Math.PI, 2);
    expect(v[1]).toBeCloseTo((0.25 * 0.2 + 0.2 * 10 * 0.5) * Math.PI, 2);
    expect(v[2]).toBeCloseTo((1 * 0.2 + 0.3 * 10 * 0.25) * Math.PI, 2);
    expect(() => lightMapSum(THREE, [{ pic: a, strength: 1, color: [1, 1, 1] }, { pic: { width: 2, height: 1, data: new Float32Array(8) }, strength: 1, color: [1, 1, 1] }])).toThrow("differ in size");
  });
  it("finds the lantern's place among the bake's lights", () => {
    expect(kitLanternAt({ size: 1, mode: "indirect", uv_channel: {}, layers: {}, lights: [{ id: "sky", position: [0, 0, 0], layer: "sky" }, { id: "corner_left.lantern", position: [-4.25, -8.04, -33.8], layer: "lantern" }] })).toEqual([-4.25, -8.04, -33.8]);
    expect(kitLanternAt({ size: 1, mode: "indirect", uv_channel: {}, layers: {} })).toBeNull();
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

describe("the kit look", () => {
  it("keeps L1's fill, occlusion and haze, with its own key, rain, lantern and grade", () => {
    expect(isLook("kit")).toBe(true);
    const { rain, kit, key, sky, haze, grade, lamps, paperGlow, ...rest } = LOOKS.kit;
    const { rain: r1, key: k1, sky: _s, haze: h1, grade: g1, lamps: _l, paperGlow: _p, ...l1 } = LOOKS.L1;
    expect(rest).toEqual(l1);
    expect(kit).toBe(true);
    expect(rain.soft).toBeGreaterThan(1);
    expect(rain.alpha).toBeLessThan(r1.alpha);
    // One key, from behind the camera (+z, the lane's open end), weaker than L1's; the letter has no glow of its own.
    expect(key.to[2]).toBeGreaterThan(0);
    expect(key.i).toBeLessThan(k1.i);
    expect(paperGlow).toBe(0);
    expect(lamps.mirror).toBeGreaterThan(0);
    expect(lamps.i).toBe(0); // the lantern's light on the stone is the bake's, not a live light as well
    expect({ ...haze, sun: h1.sun }).toEqual(h1);
    expect(grade.warmCut).toBeLessThan(g1.warmCut);
    expect(sky.zen).toBeGreaterThan(0);
  });
  it("its mirror uniforms start off (no mirror until the mirror pass draws one)", () => {
    const u = lookUniforms(THREE, LOOKS.kit, -8.92, []);
    expect(u.uLkReflK.value.w).toBe(0);
    expect(u.uLkRaw.value).toBe(0);
    expect(u.uLkRefl.value).toBeNull();
  });
  it("its softer rain changes its own program only: L1's rain shader is as it was", () => {
    const vs = (name: "L1" | "kit"): string => {
      const u = lookUniforms(THREE, LOOKS[name], -8.92, []);
      return (softRain(THREE, LOOKS[name], u).mesh.material as THREE.ShaderMaterial).vertexShader;
    };
    expect(vs("L1")).toContain("float wd=max(wpx,1.)+coc;");
    expect(vs("L1")).not.toContain("smoothstep(.3,1.2,z)");
    expect(vs("kit")).toContain("float wd=max(wpx,2.40)+coc;");
    expect(vs("kit")).toContain("smoothstep(.3,1.2,z)");
  });

describe("the lights' looks (sun, dusk, soft)", () => {
  const names = ["sun", "dusk", "soft"] as const;
  it("each is one light on two lanes: the kit's and the code's differ only in what is the lane's own", () => {
    for (const n of names) {
      expect(isLook(n)).toBe(true);
      expect(isLook(`kit-${n}`)).toBe(true);
      const code = LOOKS[n];
      const kit = LOOKS[`kit-${n}`];
      expect(code.kit).toBeUndefined();
      expect(code.kitLight).toBeUndefined();
      expect(kit.kit).toBe(true);
      expect(kit.kitLight).toBeDefined();
      for (const k of ["key", "hemi", "env", "waterEnv", "haze", "sky", "skyK", "grade", "lamps", "lit", "rain"] as const) expect(kit[k]).toEqual(code[k]);
    }
  });
  it("leaves the tested looks and the kit look as they were, and knows no other name", () => {
    expect(LOOKS.kit.kitLight).toBeUndefined();
    expect(LOOKS.kit.smear).toBeUndefined();
    expect(lookUniforms(THREE, LOOKS.kit, -8.92, []).uLkReflK.value.y).toBeCloseTo(0.014);
    expect(LOOKS.L1.key.to).toEqual([-0.12, 0.75, -0.65]);
    for (const s of ["", "kit-", "toString", "L4", null, undefined]) expect(isLook(s)).toBe(false);
  });
  it("gives each look one motivated light: a sun with a hard shadow, a lantern, or a broad soft key", () => {
    expect(LOOKS.sun.key.radius).toBeLessThan(LOOKS.L1.key.radius);
    expect(LOOKS.sun.key.to[2]).toBeGreaterThan(0);
    expect(LOOKS.dusk.lamps.i).toBeGreaterThan(0);
    expect(LOOKS["kit-dusk"].kitLight!.lantern).toBeGreaterThan(0);
    expect(LOOKS["kit-sun"].kitLight!.lantern).toBe(0);
    expect(LOOKS.soft.key.radius).toBeGreaterThan(LOOKS.L1.key.radius);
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
  it("changes only the coast's first moment, and only under a look that asks", () => {
    const take = coastDay();
    expect(coastDay(undefined)).toBe(take);
    const sun = LOOKS["kit-sun"].coast!;
    const day = coastDay(sun);
    expect(day[0]).toMatchObject(sun);
    expect(day[0]!.near).toBe(take[0]!.near);
    expect(day.slice(1)).toEqual(take.slice(1));
    for (const name of ["L1", "L2", "L3", "kit"] as const) expect(LOOKS[name].coast, name).toBeUndefined();
    for (const name of ["L1", "L2", "L3", "kit", "kit-dusk", "kit-soft"] as const) expect(LOOKS[name].culvert, name).toBeUndefined();
  });
  it("adds the kit paper's light after the glow's share, so the share (0) cannot wipe it out", () => {
    const scene = new THREE.Scene();
    const sky = new THREE.Mesh(new THREE.SphereGeometry(1), new THREE.ShaderMaterial({ fragmentShader: "void main(){vec3 c=vec3(0.);gl_FragColor = vec4(c, 1.0);}" }));
    const letter = new THREE.Group();
    const paper = new THREE.MeshStandardMaterial({ map: new THREE.Texture() });
    letter.add(new THREE.Mesh(new THREE.PlaneGeometry(1, 1), paper));
    scene.add(letter);
    applyLook(THREE, scene, sky, lookUniforms(THREE, LOOKS["kit-sun"], 0, []), [], true, letter);
    const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
    paper.onBeforeCompile(sh as never, undefined as never);
    const f = sh.fragmentShader;
    const share = f.indexOf("totalEmissiveRadiance*=uLkEmK");
    expect(share).toBeGreaterThan(-1);
    expect(f.indexOf("uLkPipe*(")).toBeGreaterThan(share);
    expect(f.indexOf("directionalLights[0].color*max(dot(-normal")).toBeGreaterThan(share);
    expect(LOOKS["kit-sun"].paperGlow).toBe(0);
  });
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
