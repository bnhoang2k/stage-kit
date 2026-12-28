import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { SURFACES, type Pictures } from "../../bars/02-letter/scene/surfaces.ts";
import { codeKey, codeMaterial } from "../../bars/02-letter/scene/coded.ts";
import { newWaterLight } from "../../bars/02-letter/scene/coast.ts";
import { makeStreet } from "../../bars/02-letter/scene/street.ts";
import { KIT_BARREL_BACK, KIT_NEAR_Z, kitGroundUVs } from "../../bars/02-letter/scene/kitlane.ts";

// The dawn town is lit by an overcast dome. The gutter's water and the brook's are one water (coded.ts aqShade).

/** The street's surfaces, made as the take makes them (code surfaces need no pictures). */
function streetPictures(): Pictures & { made: Map<string, THREE.MeshStandardMaterial> } {
  const made = new Map<string, THREE.MeshStandardMaterial>();
  return {
    made,
    of(name) {
      let m = made.get(name);
      if (!m) made.set(name, (m = codeMaterial(THREE, SURFACES[name]!.code!)));
      return m;
    },
    paper: {} as Pictures["paper"],
    scans: [],
  };
}

/** A shader as three.js hands it to onBeforeCompile, from its own standard material's chunks. */
function compiled(m: THREE.MeshStandardMaterial): { uniforms: Record<string, { value: unknown }>; fragmentShader: string; vertexShader: string } {
  const sh = { uniforms: {} as Record<string, { value: unknown }>, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  m.onBeforeCompile(sh as never, undefined as never);
  return sh;
}

describe("one water: the gutter's and the brook's are one shader", () => {
  const town = newWaterLight(THREE);
  town.skyZ.setRGB(0.1, 0.2, 0.3);
  town.amb.setRGB(0.05, 0.06, 0.07);
  const outlet = newWaterLight(THREE);
  outlet.amb.setRGB(0.2, 0.2, 0.2);
  outlet.sunC.setRGB(Math.PI, Math.PI, Math.PI);
  outlet.sun.set(0, 0.5, 0);
  const pics = streetPictures();
  const stone = new THREE.MeshStandardMaterial();
  const street = makeStreet(THREE, pics, { town, outlet }, { nearZ: KIT_NEAR_Z, barrelBack: KIT_BARREL_BACK, ground: { setts: stone, flags: stone, kerb: stone, uvs: kitGroundUVs } });
  const water = pics.made.get("GutterWater")!;
  const u = water.userData["water"] as Record<string, { value: THREE.Color | THREE.Vector3 | number }>;

  it("the gutter is one mesh, lit by the take's dawn and, beyond the pipe, by the coast's light", () => {
    const meshes: THREE.Mesh[] = [];
    street.group.traverse((o) => {
      if ((o as THREE.Mesh).isMesh && (o as THREE.Mesh).material === water) meshes.push(o as THREE.Mesh);
    });
    expect(meshes).toHaveLength(1);
    expect((u["uSkyZ"]!.value as THREE.Color).toArray()).toEqual([0.1, 0.2, 0.3]);
    expect((u["uAmb"]!.value as THREE.Color).toArray()).toEqual([0.05, 0.06, 0.07]);
    // The outlet's light: its sky's light plus the sun's, as diffuse (sunC * sun.y / pi).
    expect((u["uLightB"]!.value as THREE.Color).toArray().map((v) => +v.toFixed(6))).toEqual([0.7, 0.7, 0.7]);
  });
  it("it draws its own light (no environment map), the town's water a define of the brook's program", () => {
    const brook = codeMaterial(THREE, SURFACES["BrookWater"]!.code!);
    const g = compiled(water).fragmentShader;
    const b = compiled(brook).fragmentShader;
    expect(water.envMap).toBeNull();
    expect(brook.envMap).toBeNull();
    for (const s of [g, b]) expect(s).toContain("outgoingLight=aqShade(vWP,aqA);");
    expect(water.defines?.["TOWN"]).toBe("");
    expect(brook.defines?.["TOWN"]).toBeUndefined();
    expect(water.customProgramCacheKey()).not.toBe(brook.customProgramCacheKey());
    expect(codeKey(SURFACES["GutterWater"]!.code!)).not.toBe(codeKey(SURFACES["BrookWater"]!.code!));
  });
  it("the brook seen from the sea after the boat has gone is its held water", () => {
    const held = codeMaterial(THREE, SURFACES["BrookWaterHeld"]!.code!);
    expect(held.userData["water"]).toBeUndefined();
    expect(compiled(held).fragmentShader).not.toContain("aqShade");
  });
});

describe("the town's slates", () => {
  it("are two programs: the rained-on dawn slate carries its wetness, rings and run-off, the dry night one none of it", () => {
    expect(codeKey(SURFACES["Slate"]!.code!)).toBe("code-slate");
    expect(codeKey(SURFACES["SlateWet"]!.code!)).toBe("code-slate-RAIN");
    const mat = (n: string) => codeMaterial(THREE, SURFACES[n]!.code!);
    // The slate's source carries the rain inside "#ifdef RAIN", which only the dawn slate defines: without it the block is not compiled.
    expect(mat("SlateWet").defines?.["RAIN"]).toBe("");
    expect(mat("Slate").defines?.["RAIN"]).toBeUndefined();
    const night = compiled(mat("Slate")).fragmentShader;
    const dry = night.replace(/\n#ifdef RAIN\n[\s\S]*?\n#endif\n\}/, "}");
    expect(night).toContain("rainSplash(");
    expect(dry).not.toMatch(/rainSplash|sRef|#ifdef RAIN/);
  });
  it("the second family is a blue-grey in the rain, where its purple read violet, and keeps its purple at night", () => {
    for (const n of ["Slate", "SlateWet"]) expect(compiled(codeMaterial(THREE, SURFACES[n]!.code!)).fragmentShader, n).toContain("fam<.8?(uWet>0.?vec3(.151,.157,.17):vec3(.17,.145,.178)):");
    expect(SURFACES["Slate"]!.code!.wet).toBeUndefined();
    expect(SURFACES["SlateWet"]!.code!.wet).toBeGreaterThan(0);
  });
});
