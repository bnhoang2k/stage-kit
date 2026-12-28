import * as THREE from "three";
import type { Cutout, Finish, Grade, GrainDepth } from "../types.js";
import { BOX_VERT, createQuad, intersect } from "../stage/composite.js";
import { TENT_GLSL, createBloom, levelWeights } from "./bloom.js";
import type { BloomView } from "./bloom.js";
import { GRAIN_GLSL, LUMA_GLSL } from "./grain.js";
import { LIGHT_GLSL } from "./light.js";
import { PLAIN_GRADE } from "./stock.js";
import { TONE_GLSL, TONE_ID } from "./tone.js";

/**
 * Steps 2 to 4 of the finishing pass, per view over the part of its box on screen. The frame holds premultiplied
 * linear light; this un-premultiplies, adds the bloom, applies exposure, the grade's `light` step and the tone curve, encodes to sRGB, then
 * grades (contrast, saturation, lift and gain, vignette) and premultiplies again (as three's OutputPass does). Grain, dither and the white snap come last, on the stored value.
 *
 * The encode sits right after the tone curve, not after grain: grain takes its luma after the sRGB encode,
 * and the dither's 1/255 is one step of the 8-bit value the canvas stores.
 * Contrast, saturation, lift, gain and vignette then work on display values, around contrast's 0.5 pivot.
 */
const FILM_FRAG = /* glsl */ `
  uniform sampler2D uFrame;
  uniform vec2 uRes;        // canvas size, buffer px
  uniform vec2 uWin;        // window size, CSS px
  uniform sampler2D uBloom;
  uniform vec2 uBloomTexel;
  uniform float uBloomGain; // strength over the view's total level weight; 0 for no bloom
  uniform vec4 uView;       // the view's whole box, CSS px, for the vignette
  uniform float uExposure;
  uniform float uLightOn;   // 0 at the light defaults, so those pixels skip the step and cannot move
  uniform vec3 uLight;      // contrast, saturation, split
  uniform int uTone;
  uniform float uContrast;
  uniform float uSaturation;
  uniform float uLift;
  uniform float uGain;
  uniform float uVignette;
  uniform float uGrain;
  uniform uint uSeed;
  // Grain by depth (SceneDef.grainDepth). uDepthOn 0: full grain. uDepthNF: the camera's near and far (m).
  // uDepthGrain: from (m), to (m), amount. uDepthTexel: 1 / the depth texture's size.
  uniform float uDepthOn;
  uniform sampler2D uDepth;
  uniform vec2 uDepthNF;
  uniform vec3 uDepthGrain;
  uniform vec2 uDepthTexel;
  ${LUMA_GLSL}
  ${LIGHT_GLSL}
  ${TONE_GLSL}
  ${TENT_GLSL}
  ${GRAIN_GLSL}
  // The far share of one depth sample: the depth value to view-space metres, then smoothstep(from, to, metres).
  float skFarAt(vec2 at) {
    float z = texture2D(uDepth, clamp(at, 0.5 * uDepthTexel, 1.0 - 0.5 * uDepthTexel)).r;
    float m = uDepthNF.x * uDepthNF.y / (uDepthNF.y - z * (uDepthNF.y - uDepthNF.x));
    return smoothstep(uDepthGrain.x, uDepthGrain.y, m);
  }
  void main() {
    vec2 uv = gl_FragCoord.xy / uRes;
    vec4 f = texture2D(uFrame, uv);
    float a = clamp(f.a, 0.0, 1.0);
    vec3 c = a > 0.0 ? f.rgb / a : vec3(0.0);
    if (uBloomGain > 0.0) c += uBloomGain * skTent9(uBloom, uv, uBloomTexel);
    c *= uExposure;
    if (uLightOn > 0.5) c = skLight(c, uLight);
    c = skTone(c, uTone);
    c = skEncodeSRGB(c);
    c = (c - 0.5) * uContrast + 0.5;
    c = mix(vec3(dot(c, SK_LUMA)), c, uSaturation);
    c = uLift + c * (uGain - uLift);
    // Vignette relative to the box: d is 0 at its centre and dot(d, d) is 0.5 at a corner, so the corner darkens by uVignette.
    vec2 css = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) * uWin / uRes;
    vec2 d = (css - uView.xy) / uView.zw - 0.5;
    c *= 1.0 - uVignette * 2.0 * dot(d, d);
    c = clamp(c, 0.0, 1.0);
    // Grain by depth: the far share averaged over the 3 x 3 depth samples around this pixel (each classed on its own, never the
    // depth averaged), the grain scaled by mix(1, amount, share). The view's depth texture spans its whole box; v is 0 at the top.
    float grain = uGrain;
    if (uDepthOn > 0.5) {
      vec2 at = vec2(d.x + 0.5, 0.5 - d.y);
      float share = 0.0;
      for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) share += skFarAt(at + vec2(float(i), float(j)) * uDepthTexel);
      grain *= mix(1.0, uDepthGrain.z, share / 9.0);
    }
    gl_FragColor = vec4(skFilm(c * a, a, grain, uSeed), a);
  }
`;

// A bypass view's pixels as they are: premultiplied, linear, no film.
const RAW_FRAG = /* glsl */ `
  uniform sampler2D uFrame;
  uniform vec2 uRes;
  void main() { gl_FragColor = texture2D(uFrame, gl_FragCoord.xy / uRes); }
`;

/**
 * A view's grain by depth for the finishing pass (`SceneDef.grainDepth`): its target's resolved depth, the camera's near and far it was
 * drawn with, and the scene's distances. Null or left out: full grain.
 */
export type FinishDepth = { texture: THREE.Texture; near: number; far: number; grain: GrainDepth };

export type FinishView = { cutout: Cutout; grade: Grade; finish: Finish; depth?: FinishDepth | null };

export type FinishPass = {
  /**
   * Turns the frame target into the canvas's pixels. `fallback` skips the bloom this frame (8-bit targets, where no
   * light is above 1.0). `seed` is the stage's frame index, for the grain and the dither.
   */
  run(frame: THREE.WebGLRenderTarget, views: FinishView[], fallback: boolean, seed: number): void;
  /** How many view pyramids the bloom has built. */
  readonly bloomRuns: number;
  dispose(): void;
};

/** The finishing pass. With `float` off no bloom pyramid is made. */
export function createFinish(renderer: THREE.WebGLRenderer, opts: { float: boolean }): FinishPass {
  const quad = createQuad();
  const bloom = opts.float ? createBloom(quad) : null;
  const box = { uBox: { value: new THREE.Vector4() }, uWin: { value: new THREE.Vector2() } };
  const shared = { uFrame: { value: null }, uRes: { value: new THREE.Vector2() } };
  const pass = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>): THREE.ShaderMaterial =>
    new THREE.ShaderMaterial({ vertexShader: BOX_VERT, fragmentShader, uniforms, blending: THREE.NoBlending, depthTest: false, depthWrite: false, side: THREE.DoubleSide });
  const film = pass(FILM_FRAG, {
    ...box,
    ...shared,
    uBloom: { value: null },
    uBloomTexel: { value: new THREE.Vector2() },
    uBloomGain: { value: 0 },
    uView: { value: new THREE.Vector4() },
    uExposure: { value: 1 },
    uLightOn: { value: 0 },
    uLight: { value: new THREE.Vector3(1, 1, 0) },
    uTone: { value: 0 },
    uContrast: { value: 1 },
    uSaturation: { value: 1 },
    uLift: { value: 0 },
    uGain: { value: 1 },
    uVignette: { value: 0 },
    uGrain: { value: 0 },
    uSeed: { value: 0 },
    uDepthOn: { value: 0 },
    uDepth: { value: null },
    uDepthNF: { value: new THREE.Vector2(0.1, 1000) },
    uDepthGrain: { value: new THREE.Vector3(0, 1, 1) },
    uDepthTexel: { value: new THREE.Vector2(1, 1) },
  });
  const raw = pass(RAW_FRAG, { ...box, ...shared });
  const size = new THREE.Vector2();
  const res = new THREE.Vector2();

  return {
    run(frame, views, fallback, seed) {
      renderer.getSize(size);
      const win = { w: size.x, h: size.y };
      const screen = { x: 0, y: 0, w: win.w, h: win.h };
      const shown = views
        .map((v) => {
          const seen = v.cutout.clip ? intersect(v.cutout.box, v.cutout.clip) : v.cutout.box;
          return { ...v, rect: intersect(seen, screen) };
        })
        .filter((v) => v.rect.w > 0 && v.rect.h > 0);

      // Everything outside the views' rects is the cleared, transparent canvas.
      renderer.setRenderTarget(null);
      renderer.clear(true, false, false);
      (box.uWin.value as THREE.Vector2).set(win.w, win.h);
      shared.uFrame.value = frame.texture as never;
      // The canvas size, not the frame's: the governor may draw the frame smaller than the canvas, and the pass reads it by uv.
      renderer.getDrawingBufferSize(res);
      (shared.uRes.value as THREE.Vector2).copy(res);
      const fu = film.uniforms as Record<string, THREE.IUniform>;
      for (const v of shown) {
        (box.uBox.value as THREE.Vector4).set(v.rect.x, v.rect.y, v.rect.w, v.rect.h);
        if (v.finish === "bypass") {
          quad.draw(renderer, raw, null);
          continue;
        }
        const g = v.finish === "plain" ? PLAIN_GRADE : v.grade;
        const weights = levelWeights(g.bloom.radius);
        const total = weights.reduce((s, w) => s + w, 0);
        // 1. This view's own bloom: its pyramid is built from its rect alone and lands on it alone.
        const bv: BloomView = { rect: v.rect, threshold: g.bloom.threshold, weights };
        const glow = bloom && !fallback && g.bloom.strength > 0 ? bloom.run(renderer, frame, bv, win) : null;
        const blooms = glow !== null && total > 0;
        // 2 to 4, over the view's on-screen rect.
        (fu["uBloom"] as THREE.IUniform).value = blooms ? glow.texture : null;
        if (blooms) (fu["uBloomTexel"]?.value as THREE.Vector2).set(1 / glow.width, 1 / glow.height);
        (fu["uBloomGain"] as THREE.IUniform).value = blooms ? g.bloom.strength / total : 0;
        (fu["uView"]?.value as THREE.Vector4).set(v.cutout.box.x, v.cutout.box.y, v.cutout.box.w, v.cutout.box.h);
        (fu["uExposure"] as THREE.IUniform).value = g.exposure;
        const { contrast, saturation, split } = g.light;
        (fu["uLightOn"] as THREE.IUniform).value = contrast !== 1 || saturation !== 1 || split !== 0 ? 1 : 0;
        (fu["uLight"]?.value as THREE.Vector3).set(contrast, saturation, split);
        (fu["uTone"] as THREE.IUniform).value = TONE_ID[g.tone];
        (fu["uContrast"] as THREE.IUniform).value = g.contrast;
        (fu["uSaturation"] as THREE.IUniform).value = g.saturation;
        (fu["uLift"] as THREE.IUniform).value = g.lift;
        (fu["uGain"] as THREE.IUniform).value = g.gain;
        (fu["uVignette"] as THREE.IUniform).value = g.vignette;
        (fu["uGrain"] as THREE.IUniform).value = g.grain;
        (fu["uSeed"] as THREE.IUniform).value = seed >>> 0;
        const dp = v.depth;
        const img = dp?.texture.image as { width?: number; height?: number } | undefined;
        const useDepth = dp != null && g.grain > 0 && (img?.width ?? 0) > 0 && (img?.height ?? 0) > 0;
        (fu["uDepthOn"] as THREE.IUniform).value = useDepth ? 1 : 0;
        (fu["uDepth"] as THREE.IUniform).value = useDepth ? dp.texture : null;
        if (useDepth) {
          (fu["uDepthNF"]?.value as THREE.Vector2).set(dp.near, dp.far);
          (fu["uDepthGrain"]?.value as THREE.Vector3).set(dp.grain.from, dp.grain.to, dp.grain.amount);
          (fu["uDepthTexel"]?.value as THREE.Vector2).set(1 / (img?.width ?? 1), 1 / (img?.height ?? 1));
        }
        quad.draw(renderer, film, null);
      }
    },
    get bloomRuns() {
      return bloom?.runs ?? 0;
    },
    dispose() {
      bloom?.dispose();
      film.dispose();
      raw.dispose();
      quad.dispose();
    },
  };
}
