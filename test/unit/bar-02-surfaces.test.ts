import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import * as THREE from "three";
import { makePaper } from "../../bars/02-letter/scene/paper.ts";
import { COAST_GROUND, KIT_COAST_SURFACES, KIT_SURFACES, NIGHT_FAMILY, PAPER, SCANS, SURFACES, TOWN_DAWN, TOWN_NIGHT, kitCoastPictureNames, kitPictureNames, paperNames, pictureLoader, pictureNames, type Surface } from "../../bars/02-letter/scene/surfaces.ts";
import { DAWN_ZENITH, FAMILY_PLAIN, WALL_SCANS, codeKey, codeMaterial } from "../../bars/02-letter/scene/coded.ts";
import { RAIN_CLOCK } from "../../bars/02-letter/scene/take.ts";

/** The scan files a surface reads. */
const scanFiles = (s: Surface): string[] => (s.code?.scans ?? []).flatMap((set) => Object.values(SCANS[set].files).map((f) => "scan/" + f));

describe("pictureNames", () => {
  it("paint-kit: colour is jpg, normal and rough are png", () => {
    expect(pictureNames({ maker: "paint-kit", file: "oak" })).toEqual({ color: "oak_color.jpg", normal: "oak_normal.png", rough: "oak_rough.png" });
  });
  it("plain, code and no file give null", () => {
    expect(pictureNames({ maker: "plain" })).toBeNull();
    expect(pictureNames({ maker: "code", code: { kind: "slate" } })).toBeNull();
    expect(pictureNames({ maker: "paint-kit" })).toBeNull();
  });
});

describe("the pictures in surfaces/", () => {
  it("are the ones the page's loaders ask for: none is missing, and none lies there unread", () => {
    const dir = new URL("../../bars/02-letter/surfaces/", import.meta.url);
    const sidecar = (n: string): { color?: string } => JSON.parse(readFileSync(new URL(n + ".json", dir), "utf8")) as { color?: string };
    const read = new Set([
      ...Object.values(SURFACES).flatMap((s) => [...Object.values(pictureNames(s) ?? {}), ...scanFiles(s)]),
      ...[PAPER.front, PAPER.back].flatMap((n) => Object.values(paperNames(n, sidecar(n)))),
      ...Object.values(KIT_SURFACES).flatMap(kitPictureNames),
      ...Object.values(KIT_COAST_SURFACES).flatMap(kitCoastPictureNames),
      ...Object.values(COAST_GROUND.files).map((f) => "scan/" + f),
    ]);
    const there = readdirSync(dir, { recursive: true, encoding: "utf8" }).filter((f) => /\.(png|jpg|webp)$/.test(f));
    expect(there.sort()).toEqual([...read].sort());
  });
});

describe("pictureLoader", () => {
  it("asks for a file once, whoever reads it, and sets it up as a repeating picture", async () => {
    const asked: string[] = [];
    class TextureLoader {
      loadAsync(u: string): Promise<THREE.Texture> {
        asked.push(u.split("/surfaces/")[1]!);
        return u.endsWith("gone.png") ? Promise.reject(new Error("404")) : Promise.resolve(new THREE.Texture());
      }
    }
    const load = pictureLoader({ ...THREE, TextureLoader } as unknown as typeof THREE);
    const [a, b, n] = await Promise.all([load("flags_color.jpg", true), load("flags_color.jpg", true), load("flags_normal.png", false)]);
    expect(b).toBe(a);
    expect(await load("flags_color.jpg", true)).toBe(a);
    expect(asked).toEqual(["flags_color.jpg", "flags_normal.png"]);
    expect([a.wrapS, a.wrapT, a.anisotropy, a.colorSpace]).toEqual([THREE.RepeatWrapping, THREE.RepeatWrapping, 8, THREE.SRGBColorSpace]);
    expect(n.colorSpace).toBe(THREE.NoColorSpace);
    await expect(load("gone.png", false)).rejects.toThrow("bar 02: the picture did not load: gone.png");
  });
});

describe("paperNames", () => {
  it("colour is png when the sidecar says so, else jpg; normal and rough are png", () => {
    expect(paperNames("letter_written", { color: "png" })).toEqual({ color: "letter_written_color.png", normal: "letter_written_normal.png", rough: "letter_written_rough.png" });
    // The back reads the front's relief: they are two sides of one sheet.
    expect(paperNames("letter_blank", {})).toEqual({ color: "letter_blank_color.jpg", normal: "letter_written_normal.png", rough: "letter_blank_rough.png" });
  });
});

describe("the letter", () => {
  it("letter faces carry all three pictures", () => {
    const set = () => ({ color: new THREE.Texture(), normal: new THREE.Texture(), rough: new THREE.Texture() });
    const [front, back] = [set(), set()];
    const paper = makePaper(THREE, { front, back });
    const mats = new Set<THREE.MeshStandardMaterial>();
    paper.group.traverse((o) => {
      if (o instanceof THREE.Mesh) mats.add(o.material as THREE.MeshStandardMaterial);
    });
    expect(mats.size).toBe(2);
    const [f, b] = [...mats] as [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
    expect([f.map, f.normalMap, f.roughnessMap]).toEqual([front.color, front.normal, front.rough]);
    expect([b.map, b.normalMap, b.roughnessMap]).toEqual([back.color, back.normal, back.rough]);
    expect([f.roughness, b.roughness]).toEqual([1, 1]);
  });
});

describe("the town's surfaces", () => {
  it("every surface the town asks for is named in SURFACES and made in code", () => {
    for (const name of [...TOWN_NIGHT, ...TOWN_DAWN, "Brick", "BrickWet"]) expect(SURFACES[name]?.maker, name).toBe("code");
  });
  it("brick and grain together keep both defines, and the program key names both", () => {
    const m = codeMaterial(THREE, { kind: "wall", brick: true, grain: "y" });
    expect(m.defines).toMatchObject({ BRICK: "", GRAIN_Y: "" });
    expect(m.customProgramCacheKey()).toBe("code-wall-BRICK-GRAIN_Y");
  });
  it("a surface's wet and dry forms share one program; the canyon walls have their own", () => {
    const key = (n: string): string => codeKey(SURFACES[n]!.code!);
    expect(key("Wall")).toBe(key("WallWet"));
    expect(key("Wall")).not.toBe(key("Brick"));
    expect(key("Dressing")).toBe(key("DressingWet"));
    expect(key("Iron")).toBe(key("IronWet"));
  });
  it("the night's walls carry a tint per family and the dawn's none, as uniforms of the one program", () => {
    expect(SURFACES["Wall"]!.code!.family).toBe(NIGHT_FAMILY);
    expect(SURFACES["Brick"]!.code!.family).toBe(NIGHT_FAMILY);
    expect(SURFACES["WallWet"]!.code!.family).toBeUndefined();
    expect(SURFACES["BrickWet"]!.code!.family).toBeUndefined();
    expect(NIGHT_FAMILY.fam).toHaveLength(WALL_SCANS.length);
    for (const g of NIGHT_FAMILY.fam) for (const v of g) expect(v > 0 && v < 2.5, String(v)).toBe(true);
    // The uniforms a wall's program receives: the tint it was given, else no tint and the dawn's spread of tone.
    const uniformsOf = (family?: typeof NIGHT_FAMILY): Record<string, { value: unknown }> => {
      const m = codeMaterial(THREE, { kind: "wall", ...(family ? { family } : {}) });
      const sh = { uniforms: {} as Record<string, { value: unknown }>, vertexShader: "", fragmentShader: "" };
      m.onBeforeCompile(sh as never, undefined as never);
      return sh.uniforms;
    };
    const night = uniformsOf(NIGHT_FAMILY);
    expect((night["uFamT"]!.value as THREE.Vector3[]).map((v) => v.toArray())).toEqual(NIGHT_FAMILY.fam.map((g) => [...g]));
    expect(night["uSpread"]!.value).toBe(NIGHT_FAMILY.spread);
    const dawn = uniformsOf();
    expect((dawn["uFamT"]!.value as THREE.Vector3[]).map((v) => v.toArray())).toEqual([[1, 1, 1], [1, 1, 1], [1, 1, 1], [1, 1, 1]]);
    expect(dawn["uSpread"]!.value).toBe(FAMILY_PLAIN.spread);
    expect(FAMILY_PLAIN.spread).toBe(0.12);
  });
  it("the night's and dawn's windows are different programs, made by the window maker", () => {
    expect(codeKey({ kind: "window", lit: 0.28 })).not.toBe(codeKey({ kind: "window", lit: 0 }));
    const m = codeMaterial(THREE, SURFACES["Window"]!.code!);
    expect(m.customProgramCacheKey()).toBe("window-0.28");
  });
});

const SCAN_DIR = new URL("../../bars/02-letter/surfaces/scan/", import.meta.url);

describe("the walls' scans", () => {
  it("every SCANS set has its files, and a sidecar that names its source and says CC0", () => {
    for (const [set, e] of Object.entries(SCANS)) {
      for (const f of Object.values(e.files)) expect(statSync(new URL(f, SCAN_DIR)).size, f).toBeGreaterThan(1000);
      const side = JSON.parse(readFileSync(new URL(set + ".json", SCAN_DIR), "utf8")) as Record<string, unknown>;
      expect(side["licence"], set).toBe("CC0");
      expect(side["polyhaven_id"], set).toBe(e.id);
      expect(side["page"], set).toBe("https://polyhaven.com/a/" + e.id);
      expect(side["metres"], set).toBe(e.metres);
      expect(side["mean_luminance"], set).toBe(e.meanL);
      expect(side["files"], set).toEqual(e.files);
      for (const u of Object.values(side["source_files"] as Record<string, string>)) expect(u, set).toMatch(/^https:\/\/dl\.polyhaven\.org\//);
    }
  });
  it("every scan a surface names is in SCANS, and the shader knows it", () => {
    for (const [name, s] of Object.entries(SURFACES)) for (const set of s.code?.scans ?? []) {
      expect(SCANS, name).toHaveProperty(set);
      expect(WALL_SCANS, name).toContain(set);
    }
    expect(Object.keys(SCANS).sort()).toEqual([...WALL_SCANS].sort());
    for (const name of ["Wall", "WallWet", "Brick", "BrickWet"]) expect(scanFiles(SURFACES[name]!).length, name).toBeGreaterThan(0);
    expect(scanFiles(SURFACES["Wall"]!)).toEqual(["scan/brick_color.webp", "scan/ashlar_detail.webp", "scan/rubble_detail.webp", "scan/harl_detail.webp"]);
    expect(scanFiles(SURFACES["Slate"]!)).toEqual([]);
  });
  it("a coursed scan's bed joints match its sidecar, and the shader steps its course tone at them", () => {
    const side = JSON.parse(readFileSync(new URL("ashlar.json", SCAN_DIR), "utf8")) as Record<string, unknown>;
    expect(side["courses"]).toEqual(SCANS.ashlar.courses);
    const c = SCANS.ashlar.courses;
    for (let i = 1; i < c.length; i++) expect(c[i]!).toBeGreaterThan(c[i - 1]!);
    expect(c[0]!).toBeGreaterThan(0);
    expect(c[c.length - 1]!).toBeLessThan(1);
    const m = codeMaterial(THREE, { kind: "wall", scans: ["ashlar"] }, { ashlar: { tex: [new THREE.Texture()], meanL: 0.5, tile: 0.6, courses: c } });
    const sh = { uniforms: {} as Record<string, { value: unknown }>, vertexShader: "#include <common>\n#include <begin_vertex>\n#include <beginnormal_vertex>", fragmentShader: "#include <common>\n#include <color_fragment>" };
    m.onBeforeCompile(sh as never, undefined as never);
    expect(sh.fragmentShader).toContain("float scanCourse_ashlar(float v){return step(0.11720,v)+");
    expect(sh.fragmentShader.match(/step\(0\.\d{5},v\)/g)?.length).toBe(c.length);
    expect(sh.fragmentShader).toContain("float scanEdge_ashlar(float h){float i=floor(h*7.00000);return i>5.50000?0.88480:");
    expect(sh.fragmentShader).toContain("i>0.50000?0.11720:0.;}");
  });
  it("the ashlar carries each stone's identity in its alpha, on a 3 m tile, and the shader reads it per stone", () => {
    expect(SCANS.ashlar.metres).toBe(3);
    // The WebP's chunks: an extended header with the alpha flag, a lossless alpha chunk and the lossy colour bitstream.
    const b = readFileSync(new URL(SCANS.ashlar.files.detail, SCAN_DIR));
    expect(b.toString("latin1", 0, 4)).toBe("RIFF");
    expect(b.toString("latin1", 8, 12)).toBe("WEBP");
    const chunks: Record<string, Buffer> = {};
    for (let i = 12; i < b.length; ) {
      const n = b.readUInt32LE(i + 4);
      chunks[b.toString("latin1", i, i + 4)] = b.subarray(i + 8, i + 8 + n);
      i += 8 + n + (n & 1);
    }
    expect(Object.keys(chunks)).toEqual(["VP8X", "ALPH", "VP8 "]);
    expect(chunks["VP8X"]![0]! & 0x10).toBe(0x10);
    // ALPH's header: no pre-processing, no filtering, lossless (compression 1).
    expect(chunks["ALPH"]![0]! & 0x03).toBe(1);
    expect(chunks["VP8X"]!.readUIntLE(4, 3) + 1).toBe(1024);
    const side = JSON.parse(readFileSync(new URL("ashlar.json", SCAN_DIR), "utf8")) as Record<string, unknown>;
    expect(side["bytes"]).toBe(b.length);
    expect(side["alpha"]).toMatch(/^each stone's identity/);
    expect(side["stones"]).toMatchObject({ count: 31, edge_stones: 7 });
    expect(statSync(new URL("pack_ashlar_id.py", SCAN_DIR)).size).toBeGreaterThan(1000);
    const m = codeMaterial(THREE, { kind: "wall", scans: ["ashlar"] }, { ashlar: { tex: [new THREE.Texture()], meanL: 0.5, tile: 0.6, courses: SCANS.ashlar.courses } });
    const sh = { uniforms: {} as Record<string, { value: unknown }>, vertexShader: "#include <common>\n#include <begin_vertex>\n#include <beginnormal_vertex>", fragmentShader: "#include <common>\n#include <color_fragment>" };
    m.onBeforeCompile(sh as never, undefined as never);
    // The identity decoded from the alpha (128 + 127 v), the tile's column for a hash per tile, and each course's middle (the soot's
    // shelter is read there, so it never cuts a stone through).
    expect(sh.fragmentShader).toContain("float sid=(d4.a-.50196)*2.00787");
    expect(sh.fragmentShader).toContain("scanUVc(w,uScanT.y,off,gx,gy,tc)");
    expect(sh.fragmentShader).toContain("float scanMid_ashlar(float v){float a=0.,b=1.;if(v>=0.11720)a=0.11720;else b=min(b,0.11720);");
    // A wall without the ashlar has no course middles to read.
    const mb = codeMaterial(THREE, { kind: "wall", scans: ["brick"] }, { brick: { tex: [new THREE.Texture()], meanL: 0.3, tile: 0.4 } });
    const shb = { ...sh, uniforms: {} as Record<string, { value: unknown }>, fragmentShader: "#include <common>\n#include <color_fragment>" };
    mb.onBeforeCompile(shb as never, undefined as never);
    expect(shb.fragmentShader).not.toContain("float scanMid_");
  });
  it("the scans together stay under 2.5 MB", () => {
    const files = new Set(Object.values(SCANS).flatMap((e) => Object.values(e.files)));
    let bytes = 0;
    for (const f of files) bytes += statSync(new URL(f, SCAN_DIR)).size;
    expect(bytes).toBeLessThanOrEqual(2.5 * 1024 * 1024);
  });
  it("a wall with scans compiles a branch for each and binds its pictures; a missing scan is an error", () => {
    const tex = (): THREE.Texture => new THREE.Texture();
    const scan = { brick: { tex: [tex()], meanL: 0.3, tile: 0.4 }, harl: { tex: [tex()], meanL: 0.5, tile: 0.36 } };
    const m = codeMaterial(THREE, { kind: "wall", scans: ["brick", "harl"] }, scan);
    expect(m.defines).toMatchObject({ SCAN_BRICK: "", SCAN_HARL: "" });
    expect(m.customProgramCacheKey()).toBe("code-wall-SCAN_BRICK-SCAN_HARL");
    const sh = { uniforms: {} as Record<string, { value: unknown }>, vertexShader: "#include <common>\n#include <begin_vertex>\n#include <beginnormal_vertex>", fragmentShader: "#include <common>\n#include <color_fragment>" };
    m.onBeforeCompile(sh as never, undefined as never);
    expect(sh.uniforms["uSBrick"]!.value).toBe(scan.brick.tex[0]);
    expect(sh.uniforms["uSHarl"]!.value).toBe(scan.harl.tex[0]);
    expect(sh.uniforms["uSAshlar"]).toBeUndefined();
    expect((sh.uniforms["uScanL"]!.value as THREE.Vector4).toArray()).toEqual([0.3, 1, 1, 0.5]);
    expect(sh.fragmentShader).toContain("uniform sampler2D uSHarl;");
    expect(() => codeMaterial(THREE, { kind: "wall", scans: ["rubble"] }, scan)).toThrow("bar 02: the scan rubble was not loaded");
  });
});

describe("the rain", () => {
  const RAIN = ["SlateWet", "Yard"];
  // The fragment a surface compiles to, from the chunks codeMaterial replaces.
  const frag = (name: string): string => {
    const m = codeMaterial(THREE, SURFACES[name]!.code!);
    const sh = { uniforms: {} as Record<string, { value: unknown }>, vertexShader: "#include <common>\n#include <begin_vertex>\n#include <beginnormal_vertex>", fragmentShader: "#include <common>\n#include <color_fragment>\n#include <emissivemap_fragment>" };
    m.onBeforeCompile(sh as never, undefined as never);
    return sh.fragmentShader;
  };
  it("wets only the dawn's slates and ground; the night town, the coast and the gutter's water stay as they were", () => {
    for (const [name, s] of Object.entries(SURFACES)) expect(s.code?.rain === true, name).toBe(RAIN.includes(name));
    for (const name of RAIN) expect(SURFACES[name]!.code!.wet, name).toBeGreaterThan(0);
    for (const name of ["Slate", "Sea", "GutterWater", "BrookWater", "Pipe"]) expect(frag(name), name).not.toContain("rainEnv");
  });
  it("each wet surface reflects its film after the bump, and rings and splashes on the take's clock", () => {
    for (const name of RAIN) {
      const f = frag(name);
      expect(f, name).toContain("vec3 rainEnv(vec3 P,vec3 R)");
      expect(f, name).toContain("totalEmissiveRadiance+=fr*env;");
      // What the water reflects it does not let through (the stone under a puddle gives way by the same share).
      expect(f, name).toContain("diffuseColor.rgb*=1.-fr;");
      expect(f, name).toMatch(name === "SlateWet" ? /rainSplash\(vec2\(ut,/ : /rainFloor\(p,px,/);
      expect(f, name).not.toMatch(/Math\.random|Date|performance/);
    }
    expect([...RAIN_CLOCK].sort()).toEqual([...RAIN].sort());
  });
  it("softens every wall's edge in the reflection, so no straight seam cuts a puddle", () => {
    // A hard in-or-out test on a wall's extent drew straight seams through the puddles at 16.5 to 20 s; each edge is a smoothstep over
    // the blur, and the fronts blend by cover.
    const env = frag("Yard").split("vec3 rainEnv(vec3 P,vec3 R){")[1]!.split("return c;}")[0]!;
    expect(env).not.toMatch(/H\.y<e\.w|H\.y<uLandTop|ta<min\(tf/);
    expect(env).toContain("smoothstep(-b,b,");
    expect(env).toContain("c=mix(c,fs/ws,min(ws,1.));");
    // The slates' skyline reads the ray's heading as a direction: an angle (atan) wraps and drew a seam up the roof.
    expect(frag("SlateWet").split("vec3 rainEnv(vec3 P,vec3 R){")[1]).not.toContain("atan(");
  });
  it("lays standing water flat, its edge on the stones' form, its level filtered to the pixel", () => {
    const f = frag("Yard");
    // Rings ride in the light, not in the bump (a two-pixel bump flickered the reflection in blocks).
    expect(f).toContain("h=mix(h,0.,wc);");
    expect(f).not.toMatch(/h=mix\(h,\.0009\*rg,wc\)/);
    // The water's edge leaves out the grain (gr), and is never narrower than the relief's change across a pixel.
    expect(f).toContain("hc=h-gr");
    expect(f).toContain(".0016*px/R");
    // No darker ring round a puddle: the highlight goes only where the water is deep.
    expect(f).toContain("sSpec*=1.-wc*dp;");
    expect(f).not.toContain("(1.-.45*wc)");
  });
  it("takes its sky from the dawn's lighting dome", () => {
    expect(frag("Yard")).toContain("const vec3 RZ=vec3(" + DAWN_ZENITH.map((v) => v.toFixed(5)).join(",") + ");");
  });
});
