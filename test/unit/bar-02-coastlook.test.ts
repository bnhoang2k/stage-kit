import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import * as THREE from "three";
import { BROOK_PATCH, BROOK_SHADOW, KIT_BROOK, KIT_SKY, brookMirror, brookMirrorUniforms, brookUnderLook, kitSky } from "../../bars/02-letter/scene/coastlook.ts";
import { gradeCoast, type CoastGrade } from "../../bars/02-letter/scene/kitcoast.ts";
import { codeMaterial } from "../../bars/02-letter/scene/coded.ts";
import { LOOKS } from "../../bars/02-letter/scene/look.ts";
import { OUTLET, SEA_Y } from "../../bars/02-letter/scene/route.ts";
import type { Set3 } from "../../bars/02-letter/scene/set.ts";

const BAR = new URL("../../bars/02-letter/", import.meta.url);

/** A dome as coast.ts sky() makes it: its four colour uniforms and a shader that ends in the line the grade looks for. */
function codeDome(): THREE.Mesh {
  const u = { uZ: { value: new THREE.Color(0.1, 0.2, 0.5) }, uH: { value: new THREE.Color(0.6, 0.6, 0.6) }, uG: { value: new THREE.Color() }, uD: { value: new THREE.Vector3(-0.28, 0.07, -1).normalize() } };
  return new THREE.Mesh(new THREE.SphereGeometry(118, 8, 4), new THREE.ShaderMaterial({ uniforms: u, fragmentShader: "void main(){ vec3 c = vec3(1.); gl_FragColor = vec4(c, 1.0); }" }));
}

/** The sky shader's two rules, at a view's elevation sine e: the share of the zenith's colour, and of the haze's. */
const skyShare = (e: number): number => 1 - Math.exp(-Math.max(e, 0) * KIT_SKY.zenith);
const hazeShare = (e: number): number => KIT_SKY.hazeK * Math.exp(-Math.max(e, 0) * KIT_SKY.haze);
/** The brook shader's rule: the flow's speed at z, with the outlet at `outletZ`. */
function brookSpeed(z: number, outletZ: number): number {
  const smooth = (a: number, b: number, x: number): number => ((t) => t * t * (3 - 2 * t))(Math.min(Math.max((x - a) / (b - a), 0), 1));
  const F = KIT_BROOK.flow;
  const s = F.outlet + (F.along - F.outlet) * smooth(0, 10, Math.max(outletZ - z, 0));
  return s + (F.mouth - s) * (1 - smooth(F.quicken[1], F.quicken[0], z));
}

describe("the kit coast's sky", () => {
  it("climbs from the horizon's colour toward the zenith's, none of it under the horizon, much of it at the 26 s frame's top", () => {
    expect(skyShare(0)).toBe(0);
    expect(skyShare(-0.2)).toBe(0);
    let last = 0;
    for (let e = 0.02; e <= 1; e += 0.02) {
      expect(skyShare(e)).toBeGreaterThan(last);
      expect(skyShare(e)).toBeLessThan(1);
      last = skyShare(e);
    }
    // The frame's top at 26 s is about 13 degrees over the horizon (the field of view is 38 degrees, the horizon a third down).
    expect(skyShare(Math.sin((13 * Math.PI) / 180))).toBeGreaterThan(0.5);
    // The haze is thickest at the horizon and gone by the zenith.
    expect(hazeShare(0)).toBeGreaterThan(hazeShare(0.1));
    expect(hazeShare(1)).toBeLessThan(0.01);
    // The shader holds these rules, with these numbers.
    const glsl = kitSky(THREE, codeDome(), new THREE.Color()).material.fragmentShader;
    expect(glsl).toContain("up=max(e,0.);");
    expect(glsl).toContain("mix(uH,uZ,1.-exp(-up*5.0))");
    expect(glsl).toContain("float hz=exp(-up*14.0);c=mix(c,uHz,0.55*hz);");
  });
  it("reads each point's direction from the eye, follows the camera, and is graded as the code's dome was", () => {
    const dome = codeDome();
    const old = dome.material as THREE.ShaderMaterial;
    const sky = kitSky(THREE, dome, new THREE.Color(0.7, 0.7, 0.7));
    const m = dome.material as THREE.ShaderMaterial;
    expect(m).toBe(sky.material);
    expect(m.fragmentShader).toContain("normalize(vW-cameraPosition)");
    // The day's colours are the code dome's own uniforms, which coast.ts at() sets.
    for (const k of ["uZ", "uH", "uG", "uD"]) expect(m.uniforms[k]).toBe(old.uniforms[k]);
    expect(m.depthWrite).toBe(false);
    expect(m.side).toBe(THREE.BackSide);
    const scene = new THREE.Scene();
    scene.add(dome);
    gradeCoast(THREE, scene, LOOKS["kit-sun"].kitSun!.coastGrade as CoastGrade);
    expect(m.fragmentShader).toContain("gl_FragColor = vec4(kcGrade(c), 1.0);");
    const cam = new THREE.PerspectiveCamera();
    cam.position.set(-2.6, -10, -55);
    const disc = new THREE.Mesh(new THREE.SphereGeometry(1), new THREE.MeshBasicMaterial({ color: new THREE.Color(15, 6, 1) }));
    sky.update(cam, disc);
    expect(dome.position.toArray()).toEqual(cam.position.toArray());
    expect(disc.visible).toBe(false);
    expect((m.uniforms["uSC"]!.value as THREE.Color).r).toBe(15);
    const k = m.uniforms["uSunK"]!.value as number;
    expect(k).toBe(1);
    sky.sun(false);
    expect(m.uniforms["uSunK"]!.value).toBe(0);
    sky.sun(true);
    expect(m.uniforms["uSunK"]!.value).toBe(k);
  });
  it("lets its sun go smoothly as the code's disc sets, and not at all once the code hides it", () => {
    const dome = codeDome();
    const sky = kitSky(THREE, dome, new THREE.Color());
    const u = (dome.material as THREE.ShaderMaterial).uniforms;
    const disc = new THREE.Mesh(new THREE.SphereGeometry(1), new THREE.MeshBasicMaterial());
    const at = (y: number, shown: boolean): number => {
      (u["uD"]!.value as THREE.Vector3).set(0, y, -1).normalize();
      disc.visible = shown;
      sky.update(new THREE.Object3D(), disc);
      return u["uSunK"]!.value as number;
    };
    expect(at(0.1, true)).toBe(1);
    const mid = at(-0.035, true);
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(1);
    expect(at(-0.035, false)).toBe(0);
  });
});

describe("the kit coast's brook", () => {
  it("flows fast out of the outlet, slows along the brook and quickens toward the mouth", () => {
    const oz = OUTLET[2];
    expect(brookSpeed(oz, oz)).toBeCloseTo(KIT_BROOK.flow.outlet, 6);
    const along = brookSpeed(-55, oz);
    expect(along).toBeLessThan(1);
    let last = along;
    for (let z = -60; z >= -71; z -= 0.5) {
      expect(brookSpeed(z, oz)).toBeGreaterThanOrEqual(last);
      last = brookSpeed(z, oz);
    }
    expect(brookSpeed(-72, oz)).toBeCloseTo(KIT_BROOK.flow.mouth, 6);
    // The take's clock drives it: the same z gives the same speed every time (no timers, no randomness).
    expect(brookSpeed(-64, oz)).toBe(brookSpeed(-64, oz));
    // The shader holds this rule, with these numbers.
    const glsl = BROOK_PATCH.map(([, to]) => to).join("\n");
    expect(glsl).toContain("float kbQ=1.-smoothstep(-71.0,-60.0,q.y);float sp=mix(mix(2.4,0.7,smoothstep(0.,10.,dz)),2.0,kbQ);");
  });
  it("is clearer where the silt has settled than by the outlet, and dims blue most (a peaty brook)", () => {
    const { settled, murk } = KIT_BROOK.clear;
    for (let i = 0; i < 3; i++) expect(settled[i]!).toBeLessThan(murk[i]!);
    expect(settled[2]!).toBeGreaterThan(settled[0]!);
  });
  it("every text it replaces is in the code's water, and the shadow's anchor is in three's lit shader", () => {
    const coded = readFileSync(new URL("scene/coded.ts", BAR), "utf8");
    for (const [from] of BROOK_PATCH) expect(coded, from).toContain(from);
    expect(THREE.ShaderLib.standard.fragmentShader).toContain(BROOK_SHADOW[0]);
  });
  it("patches the brook's material: its shade, bed, flow, clear water and mirror, in its own program", () => {
    const m = codeMaterial(THREE, { kind: "water" });
    const key = m.customProgramCacheKey();
    const mu = brookMirrorUniforms(THREE);
    const height = { tex: new THREE.DataTexture(), rect: new THREE.Vector4(-14, -85, 0.1, 0.1) };
    brookUnderLook(m, height, mu);
    expect(m.customProgramCacheKey()).toBe(key + "|kbbrook");
    const sh = { vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader, uniforms: {} } as unknown as THREE.WebGLProgramParametersWithUniforms;
    m.onBeforeCompile(sh, {} as THREE.WebGLRenderer);
    for (const [, to] of [...BROOK_PATCH, BROOK_SHADOW]) expect(sh.fragmentShader).toContain(to);
    // Its sunlight and glint stop in shade; the mirror's picture takes the place of the drawn banks; its uniforms are the pass's.
    expect(sh.fragmentShader).toContain("if(uKbReflK.z>.5)discard;aqShK=kbShadow();");
    expect(sh.fragmentShader).toContain("env=kbMirror(");
    expect(sh.uniforms["uKbRefl"]).toBe(mu.uKbRefl);
    expect(sh.uniforms["uKbH"]!.value).toBe(height.tex);
    // The declarations come before the first function that reads them.
    expect(sh.fragmentShader.indexOf("float aqShK=1.;")).toBeLessThan(sh.fragmentShader.indexOf("vec3 aqLight(vec3 p,float inP){"));
    expect(sh.fragmentShader.indexOf("float kbShadow(){")).toBeGreaterThan(0);
    // No clock but the take's: the brook's time is the material's uTime.
    for (const [, to] of BROOK_PATCH) expect(to).not.toMatch(/Math\.random|Date|performance/);
  });
  it("the mirror pass draws from the camera turned over in the water's level, leaves out what it should, and puts everything back", () => {
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(38, 1.6, 0.05, 140);
    camera.position.set(-2.6, SEA_Y + 0.9, -50);
    camera.lookAt(-2.6, SEA_Y, -60);
    camera.updateMatrixWorld();
    scene.add(camera);
    const water = new THREE.Mesh();
    const other = new THREE.Mesh();
    other.visible = false;
    scene.add(water, other);
    const mu = brookMirrorUniforms(THREE);
    const calls: string[] = [];
    let seen: { pos: THREE.Vector3; waterShown: boolean; inPass: number } | null = null;
    const target = { tag: "frame" };
    let current: unknown = target;
    const r = {
      getRenderTarget: () => current,
      setRenderTarget: (t: unknown) => {
        current = t;
      },
      clear: () => {},
      render: (_s: THREE.Scene, c: THREE.Camera) => {
        calls.push("render");
        seen = { pos: c.position.clone(), waterShown: water.visible, inPass: mu.uKbReflK.value.z };
      },
    } as unknown as THREE.WebGLRenderer;
    const pass = brookMirror(THREE, { scene, camera } as unknown as Set3, mu, [water, other], (on) => calls.push(on ? "on" : "off"));
    expect(pass(r, 1100, 689, false)).toBe(false);
    expect(mu.uKbReflK.value.w).toBe(0);
    expect(calls).toEqual([]);
    expect(pass(r, 1100, 689, true)).toBe(true);
    expect(mu.uKbReflK.value.w).toBe(1);
    expect(calls).toEqual(["on", "render", "off"]);
    expect(seen!.waterShown).toBe(false);
    // The brook reads "in the pass" and draws nothing there; after it, it draws again.
    expect(seen!.inPass).toBe(1);
    expect(mu.uKbReflK.value.z).toBe(0);
    expect(seen!.pos.x).toBeCloseTo(camera.position.x, 6);
    expect(seen!.pos.y).toBeCloseTo(2 * SEA_Y - camera.position.y, 6);
    expect(seen!.pos.z).toBeCloseTo(camera.position.z, 6);
    expect(water.visible).toBe(true);
    expect(other.visible).toBe(false);
    expect(current).toBe(target);
    expect((mu.uKbRefl.value as THREE.Texture).image).toMatchObject({ width: Math.round(1100 * KIT_BROOK.mirror.size), height: Math.round(689 * KIT_BROOK.mirror.size) });
    // A point on the water is its own mirror image: it lands in the mirror's picture where the camera sees it, the picture being a
    // mirror image (left and right swapped).
    const p = new THREE.Vector3(-1.9, SEA_Y, -58);
    const c = new THREE.Vector4(p.x, p.y, p.z, 1).applyMatrix4(mu.uKbReflM.value);
    const s = p.clone().project(camera);
    expect(c.x / c.w).toBeCloseTo(0.5 - 0.5 * s.x, 4);
    expect(c.y / c.w).toBeCloseTo(0.5 + 0.5 * s.y, 4);
  });
});
