import * as THREE from "three";
import { FULL_VERT, createQuad } from "../stage/composite.js";
import type { Quad } from "../stage/composite.js";
import type { HandoffDef } from "../types.js";

// src: a frame-by-frame study of a reference slide deck: a 0.7 s smoothstep crossfade of two render targets.
const DUR = 0.7;

// Premultiplied in, premultiplied out. The weights are exactly 1 and 0 at the ends, so the output is one side alone.
const FRAG = /* glsl */ `
  uniform sampler2D uA;
  uniform sampler2D uB;
  uniform float uHasA;
  uniform float uHasB;
  uniform float uWa;
  uniform float uWb;
  varying vec2 vUv;
  void main() {
    vec4 a = uHasA > 0.5 ? texture2D(uA, vUv) : vec4(0.0);
    vec4 b = uHasB > 0.5 ? texture2D(uB, vUv) : vec4(0.0);
    gl_FragColor = a * uWa + b * uWb;
  }
`;

type Gear = { quad: Quad; material: THREE.ShaderMaterial; blank: THREE.Texture };
// One set of GPU objects per renderer, shared by every crossfade made on it (a def has no dispose).
const gears = new WeakMap<THREE.WebGLRenderer, Gear>();

function gearFor(renderer: THREE.WebGLRenderer): Gear {
  let g = gears.get(renderer);
  if (!g) {
    const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1);
    blank.needsUpdate = true;
    const material = new THREE.ShaderMaterial({
      vertexShader: FULL_VERT,
      fragmentShader: FRAG,
      uniforms: {
        uA: { value: blank },
        uB: { value: blank },
        uHasA: { value: 0 },
        uHasB: { value: 0 },
        uWa: { value: 1 },
        uWb: { value: 0 },
      },
      blending: THREE.NoBlending,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    g = { quad: createQuad(), material, blank };
    gears.set(renderer, g);
  }
  return g;
}

/** The reference hand-off: A and B blended by a smoothstep of p. A page side or a missing texture counts as clear. */
export const crossfade: HandoffDef = {
  id: "crossfade",
  dur: DUR,
  create(ctx) {
    const g = gearFor(ctx.renderer);
    const u = g.material.uniforms as Record<string, { value: unknown }>;
    return {
      render({ A, B, p, out }) {
        const x = Math.min(1, Math.max(0, p));
        const s = x * x * (3 - 2 * x);
        (u["uA"] as { value: unknown }).value = A ?? g.blank;
        (u["uB"] as { value: unknown }).value = B ?? g.blank;
        (u["uHasA"] as { value: unknown }).value = A ? 1 : 0;
        (u["uHasB"] as { value: unknown }).value = B ? 1 : 0;
        (u["uWa"] as { value: unknown }).value = 1 - s;
        (u["uWb"] as { value: unknown }).value = s;
        g.quad.draw(ctx.renderer, g.material, out);
      },
    };
  },
};
