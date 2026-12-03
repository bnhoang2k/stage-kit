import * as THREE from "three";
import type { Box } from "../types.js";
import { FULL_VERT } from "../stage/composite.js";
import type { Quad } from "../stage/composite.js";
import { LUMA_GLSL } from "./grain.js";

/**
 * Step 1 of the finishing pass: a bloom pyramid, built once per blooming view, one view at a time on the same targets.
 *
 * Down: level 0 (half size) thresholds the frame inside the view's rect, its sources clamped against fireflies; then
 * 5 more levels, each half the last, with a 13-tap filter. Up: from the smallest level, each level is a 9-tap tent of
 * the one below it plus its own down level times the view's level weight.
 *
 * The clip: every pass of a view's pyramid is scissored to that view's on-screen rect, every target is cleared first,
 * and the level 0 taps are clamped inside the rect. So only the view's own light enters its pyramid, its glow stays
 * inside its rect, and the finishing pass adds it to that view alone. A lamp in one view never glows into another.
 *
 * Radius: in 0..1, how far up the 6 levels a view's glow reaches. Level i (0 the finest) has weight
 * clamp(radius * 6 - i, 0, 1): radius 1 gives every level full weight, 1/6 only the finest, 0 none.
 * The finishing pass divides the sum by the view's total weight, so strength 1 adds the light above the
 * threshold once, whatever the radius.
 */

/** src: a frame-by-frame study of a reference slide deck: it blurs across 6 octaves (13-tap down, 9-tap tent up). */
export const LEVELS = 6;

/** src: a frame-by-frame study of a reference slide deck: it clamps sources at 400 and divides by 1 + luma*.12. */
const FIREFLY_MAX = 400;
const FIREFLY_LUMA = 0.12;

/** Level weights for a radius (see the header). */
export function levelWeights(radius: number): number[] {
  return Array.from({ length: LEVELS }, (_, i) => Math.min(1, Math.max(0, radius * LEVELS - i)));
}

// src: Jimenez, "Next Generation Post Processing in Call of Duty: Advanced Warfare" (SIGGRAPH 2014): the 13-tap
// downsample (weights 0.125 centre and inner corners, 0.0625 edges, 0.03125 outer corners) and the 9-tap tent upsample
// (1 2 1 / 2 4 2 / 1 2 1, over 16). These are the same 13-tap down, 9-tap tent up that the study found in the deck.
const down13 = (tap: string): string => /* glsl */ `
  vec3 skDown13(vec2 uv, vec2 t) {
    vec3 o = ${tap}(uv) * 0.125;
    o += (${tap}(uv + t * vec2(-1.0, 1.0)) + ${tap}(uv + t * vec2(1.0, 1.0)) + ${tap}(uv + t * vec2(-1.0, -1.0)) + ${tap}(uv + t * vec2(1.0, -1.0))) * 0.125;
    o += (${tap}(uv + t * vec2(0.0, 2.0)) + ${tap}(uv + t * vec2(-2.0, 0.0)) + ${tap}(uv + t * vec2(2.0, 0.0)) + ${tap}(uv + t * vec2(0.0, -2.0))) * 0.0625;
    o += (${tap}(uv + t * vec2(-2.0, 2.0)) + ${tap}(uv + t * vec2(2.0, 2.0)) + ${tap}(uv + t * vec2(-2.0, -2.0)) + ${tap}(uv + t * vec2(2.0, -2.0))) * 0.03125;
    return o;
  }
`;

/** The 9-tap tent over `s` at `uv`, `t` one texel of `s`. Shared with the finishing pass's last upsample. */
export const TENT_GLSL = /* glsl */ `
  vec3 skTent9(sampler2D s, vec2 uv, vec2 t) {
    vec3 o = texture2D(s, uv).rgb * 4.0;
    o += (texture2D(s, uv + vec2(t.x, 0.0)).rgb + texture2D(s, uv - vec2(t.x, 0.0)).rgb + texture2D(s, uv + vec2(0.0, t.y)).rgb + texture2D(s, uv - vec2(0.0, t.y)).rgb) * 2.0;
    o += texture2D(s, uv + t).rgb + texture2D(s, uv - t).rgb + texture2D(s, uv + vec2(t.x, -t.y)).rgb + texture2D(s, uv + vec2(-t.x, t.y)).rgb;
    return o / 16.0;
  }
`;

const PREFILTER_FRAG = /* glsl */ `
  uniform sampler2D uSrc;
  uniform vec2 uTexel;     // one texel of the frame
  uniform vec2 uRes;       // level 0 size, px
  uniform vec4 uClamp;     // the view's rect in frame uv, inset half a texel: min u, min v, max u, max v
  uniform float uThreshold;
  ${LUMA_GLSL}
  vec3 skBright(vec2 uv) {
    vec3 s = min(texture2D(uSrc, clamp(uv, uClamp.xy, uClamp.zw)).rgb, vec3(${FIREFLY_MAX.toFixed(1)}));
    // src: a frame-by-frame study of a reference slide deck, k = max(0, maxChannel - thr) / maxChannel. The max() only keeps 0 / 0 out.
    float m = max(s.r, max(s.g, s.b));
    s *= max(0.0, m - uThreshold) / max(m, 1e-6);
    // The firefly divide, on the part above the threshold, so the threshold is the same for every hue.
    return s / (1.0 + dot(s, SK_LUMA) * ${FIREFLY_LUMA});
  }
  ${down13("skBright")}
  void main() { gl_FragColor = vec4(skDown13(gl_FragCoord.xy / uRes, uTexel), 1.0); }
`;

const DOWN_FRAG = /* glsl */ `
  uniform sampler2D uSrc;
  uniform vec2 uTexel;
  uniform vec2 uRes;
  vec3 skTap(vec2 uv) { return texture2D(uSrc, uv).rgb; }
  ${down13("skTap")}
  void main() { gl_FragColor = vec4(skDown13(gl_FragCoord.xy / uRes, uTexel), 1.0); }
`;

const UP_FRAG = /* glsl */ `
  uniform sampler2D uUp;    // the up level below (smaller)
  uniform sampler2D uDown;  // this level's down
  uniform vec2 uUpTexel;
  uniform vec2 uRes;
  uniform float uHasUp;
  uniform float uWeight;
  ${TENT_GLSL}
  void main() {
    vec2 uv = gl_FragCoord.xy / uRes;
    vec3 o = texture2D(uDown, uv).rgb * uWeight;
    if (uHasUp > 0.5) o += skTent9(uUp, uv, uUpTexel);
    gl_FragColor = vec4(o, 1.0);
  }
`;

/** One view as the bloom sees it: the part of its box on screen (CSS px), its threshold and its level weights. */
export type BloomView = { rect: Box; threshold: number; weights: number[] };

export type Bloom = {
  /** Builds this view's pyramid. Returns the finest up level, valid until the next call, or null when the view does not bloom. */
  run(renderer: THREE.WebGLRenderer, frame: THREE.WebGLRenderTarget, view: BloomView, win: { w: number; h: number }): THREE.WebGLRenderTarget | null;
  /** How many view pyramids have been built. */
  readonly runs: number;
  dispose(): void;
};

const material = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>): THREE.ShaderMaterial =>
  new THREE.ShaderMaterial({ vertexShader: FULL_VERT, fragmentShader, uniforms, blending: THREE.NoBlending, depthTest: false, depthWrite: false });

export function createBloom(quad: Quad): Bloom {
  const level = (): THREE.WebGLRenderTarget =>
    new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, stencilBuffer: false, generateMipmaps: false });
  const down = Array.from({ length: LEVELS }, level);
  const up = Array.from({ length: LEVELS }, level);
  const v2 = (): THREE.IUniform => ({ value: new THREE.Vector2() });
  const prefilter = material(PREFILTER_FRAG, { uSrc: { value: null }, uTexel: v2(), uRes: v2(), uClamp: { value: new THREE.Vector4() }, uThreshold: { value: 1 } });
  const downMat = material(DOWN_FRAG, { uSrc: { value: null }, uTexel: v2(), uRes: v2() });
  const upMat = material(UP_FRAG, { uUp: { value: null }, uDown: { value: null }, uUpTexel: v2(), uRes: v2(), uHasUp: { value: 0 }, uWeight: { value: 0 } });
  let runs = 0;

  const u = (m: THREE.ShaderMaterial, name: string): THREE.IUniform => m.uniforms[name] as THREE.IUniform;
  const vec = (m: THREE.ShaderMaterial, name: string): THREE.Vector2 => u(m, name).value as THREE.Vector2;

  function fit(frame: THREE.WebGLRenderTarget): void {
    let w = frame.width;
    let h = frame.height;
    for (let i = 0; i < LEVELS; i++) {
      w = Math.max(1, Math.ceil(w / 2));
      h = Math.max(1, Math.ceil(h / 2));
      const d = down[i] as THREE.WebGLRenderTarget;
      if (d.width !== w || d.height !== h) {
        d.setSize(w, h);
        (up[i] as THREE.WebGLRenderTarget).setSize(w, h);
      }
    }
  }

  /** Clears the whole target, then scissors it to `rect` (CSS px) for the passes that follow. */
  function prepare(renderer: THREE.WebGLRenderer, t: THREE.WebGLRenderTarget, rect: Box, win: { w: number; h: number }): void {
    t.scissorTest = false;
    renderer.setRenderTarget(t);
    renderer.clear(true, false, false);
    // Whole texels covering the rect; the scissor's y counts up from the bottom.
    const x0 = Math.floor((rect.x / win.w) * t.width);
    const x1 = Math.ceil(((rect.x + rect.w) / win.w) * t.width);
    const y0 = Math.floor(((win.h - rect.y - rect.h) / win.h) * t.height);
    const y1 = Math.ceil(((win.h - rect.y) / win.h) * t.height);
    t.scissor.set(x0, y0, x1 - x0, y1 - y0);
    t.scissorTest = true;
  }

  return {
    run(renderer, frame, view, win) {
      const { rect } = view;
      if (!(rect.w > 0 && rect.h > 0) || !view.weights.some((w) => w > 0)) return null;
      runs++;
      fit(frame);
      for (const t of [...down, ...up]) prepare(renderer, t, rect, win);
      const d0 = down[0] as THREE.WebGLRenderTarget;

      // Down, level 0: the view's rect of the frame, thresholded at its level, taps kept inside the rect.
      u(prefilter, "uSrc").value = frame.texture;
      vec(prefilter, "uTexel").set(1 / frame.width, 1 / frame.height);
      vec(prefilter, "uRes").set(d0.width, d0.height);
      const hu = 0.5 / frame.width;
      const hv = 0.5 / frame.height;
      (u(prefilter, "uClamp").value as THREE.Vector4).set(
        rect.x / win.w + hu,
        1 - (rect.y + rect.h) / win.h + hv,
        (rect.x + rect.w) / win.w - hu,
        1 - rect.y / win.h - hv,
      );
      u(prefilter, "uThreshold").value = view.threshold;
      quad.draw(renderer, prefilter, d0);

      // Down, levels 1 to 5.
      for (let i = 1; i < LEVELS; i++) {
        const src = down[i - 1] as THREE.WebGLRenderTarget;
        const dst = down[i] as THREE.WebGLRenderTarget;
        u(downMat, "uSrc").value = src.texture;
        vec(downMat, "uTexel").set(1 / src.width, 1 / src.height);
        vec(downMat, "uRes").set(dst.width, dst.height);
        quad.draw(renderer, downMat, dst);
      }

      // Up: level i is the tent of level i + 1 plus this level's down times its weight.
      for (let i = LEVELS - 1; i >= 0; i--) {
        const dst = up[i] as THREE.WebGLRenderTarget;
        const below = i < LEVELS - 1 ? (up[i + 1] as THREE.WebGLRenderTarget) : null;
        u(upMat, "uUp").value = below?.texture ?? null;
        u(upMat, "uHasUp").value = below ? 1 : 0;
        if (below) vec(upMat, "uUpTexel").set(1 / below.width, 1 / below.height);
        u(upMat, "uDown").value = (down[i] as THREE.WebGLRenderTarget).texture;
        u(upMat, "uWeight").value = view.weights[i] ?? 0;
        vec(upMat, "uRes").set(dst.width, dst.height);
        quad.draw(renderer, upMat, dst);
      }
      return up[0] as THREE.WebGLRenderTarget;
    },
    get runs() {
      return runs;
    },
    dispose() {
      for (const t of [...down, ...up]) t.dispose();
      for (const m of [prefilter, downMat, upMat]) m.dispose();
    },
  };
}
