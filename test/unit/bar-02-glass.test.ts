import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { SCANS, SURFACES } from "../../bars/02-letter/scene/surfaces.ts";
import { WIN_LIGHTS, codeMaterial, windowMaterial, type ScanInput } from "../../bars/02-letter/scene/coded.ts";

// The town's glass reflects the facade opposite and shows a room behind it (coded.ts WIN_GLSL winGlass). Its light,
// sky and fog (WIN_LIGHTS) read three.js r170's own environment, hemisphere light and fog by name, and the materials patch its
// shaders at named chunks. These tests fail loudly when a three.js update renames or moves any of them.

/** A three.js shader with every #include resolved, as the renderer does it. */
function resolve(src: string): string {
  return src.replace(/^[ \t]*#include +<([\w\d./]+)>/gm, (_, name: string) => {
    const chunk = (THREE.ShaderChunk as Record<string, string>)[name];
    if (chunk === undefined) throw new Error("no shader chunk " + name);
    return resolve(chunk);
  });
}

/** A material's fragment shader as onBeforeCompile leaves it, from the standard material's own source. */
function patched(m: THREE.Material): string {
  const sh = { uniforms: {} as Record<string, { value: unknown }>, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  m.onBeforeCompile(sh as never, undefined as never);
  return sh.fragmentShader;
}

const at = (s: string, needle: string): number => {
  const i = s.indexOf(needle);
  expect(i, needle).toBeGreaterThanOrEqual(0);
  return i;
};

describe("the three.js r170 internals the glass reads", () => {
  const frag = THREE.ShaderLib.standard.fragmentShader;
  it("the standard shader has every chunk the town's materials patch, the lights' and fog's declarations before the clipping planes'", () => {
    for (const c of ["common", "color_fragment", "roughnessmap_fragment", "normal_fragment_maps", "emissivemap_fragment", "aomap_fragment"]) at(frag, "#include <" + c + ">");
    const clip = at(frag, "#include <clipping_planes_pars_fragment>");
    for (const c of ["cube_uv_reflection_fragment", "envmap_common_pars_fragment", "envmap_physical_pars_fragment", "fog_pars_fragment", "lights_pars_begin"])
      expect(at(frag, "#include <" + c + ">"), c).toBeLessThan(clip);
    // The patched aomap lines scale reflectedLight's terms: it is declared before them.
    expect(at(frag, "ReflectedLight reflectedLight")).toBeLessThan(at(frag, "#include <aomap_fragment>"));
  });
  it("the environment: textureCubeUV by direction and roughness, its rotation and intensity, irradiance as pi times the roughness-1 lookup", () => {
    const C = THREE.ShaderChunk;
    expect(C.cube_uv_reflection_fragment).toContain("#ifdef ENVMAP_TYPE_CUBE_UV");
    expect(C.cube_uv_reflection_fragment).toContain("vec4 textureCubeUV( sampler2D envMap, vec3 sampleDir, float roughness )");
    expect(C.envmap_common_pars_fragment).toContain("uniform float envMapIntensity;");
    expect(C.envmap_common_pars_fragment).toContain("uniform mat3 envMapRotation;");
    expect(C.envmap_physical_pars_fragment).toContain("textureCubeUV( envMap, envMapRotation * worldNormal, 1.0 )");
    expect(C.envmap_physical_pars_fragment).toContain("return PI * envMapColor.rgb * envMapIntensity;");
  });
  it("the hemisphere light: sky and ground colours, mixed by the normal's rise; RECIPROCAL_PI", () => {
    const C = THREE.ShaderChunk;
    expect(C.lights_pars_begin).toMatch(/struct HemisphereLight \{\s*vec3 direction;\s*vec3 skyColor;\s*vec3 groundColor;\s*\};/);
    expect(C.lights_pars_begin).toContain("uniform HemisphereLight hemisphereLights[ NUM_HEMI_LIGHTS ];");
    expect(C.lights_pars_begin).toContain("float hemiDiffuseWeight = 0.5 * dotNL + 0.5;");
    expect(C.lights_pars_begin).toContain("vec3 irradiance = mix( hemiLight.groundColor, hemiLight.skyColor, hemiDiffuseWeight );");
    expect(C.common).toContain("#define RECIPROCAL_PI 0.3183098861837907");
  });
  it("the fog: its depth varying and uniforms, worked out as wFog works it out", () => {
    const C = THREE.ShaderChunk;
    for (const d of ["varying float vFogDepth;", "uniform float fogDensity;", "uniform float fogNear;", "uniform float fogFar;"]) expect(C.fog_pars_fragment).toContain(d);
    expect(C.fog_fragment).toContain("float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );");
    expect(C.fog_fragment).toContain("float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );");
    expect(WIN_LIGHTS).toContain("return 1.-exp(-fogDensity*fogDensity*vFogDepth*vFogDepth);");
    expect(WIN_LIGHTS).toContain("return smoothstep(fogNear,fogFar,vFogDepth);");
  });
});

describe("the glass's patch applies", () => {
  // Stand-in scans: the shader's text, not the pictures, is under test.
  const scan: ScanInput = Object.fromEntries((["brick", "ashlar", "rubble", "harl"] as const).map((k) => [k, { tex: [new THREE.Texture(), new THREE.Texture()], meanL: 0.4, tile: 0.6, courses: "courses" in SCANS[k] ? SCANS[k].courses : undefined }]));
  const mats: [string, THREE.Material][] = [
    ["the town's dawn wall", codeMaterial(THREE, SURFACES["WallWet"]!.code!, scan)],
    ["the town's night wall", codeMaterial(THREE, SURFACES["Wall"]!.code!, scan)],
    ["the dawn window pane", windowMaterial(THREE, 0)],
    ["the night window pane", windowMaterial(THREE, 0.3)],
  ];
  for (const [name, m] of mats)
    it(name + ": WIN_LIGHTS once, after the environment, hemisphere and fog it reads and after the glass's declarations of it", () => {
      const s = resolve(patched(m));
      const w = at(s, WIN_LIGHTS);
      expect(s.indexOf(WIN_LIGHTS, w + 1)).toBe(-1);
      for (const d of ["vec4 textureCubeUV( sampler2D envMap", "uniform float envMapIntensity;", "uniform mat3 envMapRotation;", "uniform HemisphereLight hemisphereLights[ NUM_HEMI_LIGHTS ];", "varying float vFogDepth;", "#define RECIPROCAL_PI"])
        expect(at(s, d), d).toBeLessThan(w);
      expect(at(s, "vec3 wSky(vec3 d);vec3 wIrr(vec3 n);float wFog();")).toBeLessThan(w);
      expect(at(s, "vec3 winGlass(")).toBeLessThan(w);
      // Every chunk the material patches was found: none of its includes is left in the shader it hands three.js.
      const raw = patched(m);
      const after = (src: string, c: string): string => src.slice(at(src, "#include <" + c + ">") + c.length + 11, at(src, "#include <" + c + ">") + c.length + 60);
      for (const c of ["color_fragment", "emissivemap_fragment", "aomap_fragment"]) expect(after(raw, c), c).not.toBe(after(THREE.ShaderLib.standard.fragmentShader, c));
      expect(raw).toContain(m.name === "window" ? "reflectedLight.indirectSpecular*=wOcc*wCan*(1.-wGl);" : "reflectedLight.indirectSpecular*=1.-sGl;");
    });
  it("the coast's and the street's surfaces carry none of it", () => {
    for (const n of ["CottageWall", "Stone", "BrookWater", "GutterWater", "Setts"]) {
      if (!SURFACES[n]?.code) continue;
      const s = patched(codeMaterial(THREE, SURFACES[n]!.code!, scan));
      expect(s, n).not.toContain("wSky");
      expect(s, n).not.toContain("winGlass");
    }
  });
});
