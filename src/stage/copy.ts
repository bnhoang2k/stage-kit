import * as THREE from "three";
import { FULL_VERT, createQuad } from "./composite.js";
import type { Quad } from "./composite.js";

// Premultiplied in, premultiplied out: a plain copy, so a side drawn through it is the side alone.
const FRAG = /* glsl */ `
  uniform sampler2D uTex;
  varying vec2 vUv;
  void main() {
    gl_FragColor = texture2D(uTex, vUv);
  }
`;

type Gear = { quad: Quad; material: THREE.ShaderMaterial };
const gears = new WeakMap<THREE.WebGLRenderer, Gear>();

/**
 * Copies `texture` into `out` with no hand-off between. The gate's `endpoint-identity` uses it as the reference picture of one side alone. It
 * is independent of the hand-off's own render. With no texture (a page side) it draws nothing, so `out` stays clear.
 */
export function drawCopy(renderer: THREE.WebGLRenderer, texture: THREE.Texture | null, out: THREE.WebGLRenderTarget): void {
  if (!texture) return;
  let g = gears.get(renderer);
  if (!g) {
    const material = new THREE.ShaderMaterial({
      vertexShader: FULL_VERT,
      fragmentShader: FRAG,
      uniforms: { uTex: { value: null } },
      blending: THREE.NoBlending,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    g = { quad: createQuad(), material };
    gears.set(renderer, g);
  }
  (g.material.uniforms as Record<string, { value: unknown }>)["uTex"]!.value = texture;
  g.quad.draw(renderer, g.material, out);
}
