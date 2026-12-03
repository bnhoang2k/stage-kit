import * as THREE from "three";
import { EASES } from "../clock/ease.js";
import { FULL_VERT, createQuad } from "../stage/composite.js";
import type { Quad } from "../stage/composite.js";
import type { Box, HandoffDef, Side } from "../types.js";

// src: borrowed from the deck's fold transition (a frame-by-frame study of a reference slide deck). There 1.64 s is where the last fold window ends on a longer timeline, not a swing length.
const DUR = 1.64;
// src: borrowed from the deck's fold (a frame-by-frame study of a reference slide deck: a 5% damped give on the fold angle). Here B lands from 5% too large.
const LAND = 0.05;
// The distance of the eye from the sheet, in half-heights of the box. It sets how strongly the near edge swells.
const EYE = 3;
// How dark the swinging sheet and the shadow it throws get at their darkest.
const SHEET_DARK = 0.4;
const THROW_DARK = 0.4;

const A_VERT = /* glsl */ `
  uniform float uTheta;
  uniform float uHinge;
  uniform float uSign;
  varying vec2 vUv;
  varying float vShade;
  void main() {
    vUv = position.xy;
    vec2 ndc = position.xy * 2.0 - 1.0;
    float d = ndc.x - uHinge;
    float z = uSign * d * sin(uTheta);
    gl_Position = vec4(uHinge + d * cos(uTheta), ndc.y, 0.0, 1.0 - z / ${EYE.toFixed(1)});
    // The side that swings away darkens most; the side that swings toward the eye keeps more light.
    vShade = 1.0 - ${SHEET_DARK.toFixed(2)} * sin(uTheta) * (z < 0.0 ? 1.0 : 0.6);
  }
`;

// Premultiplied in, premultiplied out. Only the colour is shaded, never the alpha, so B cannot show through the sheet.
const A_FRAG = /* glsl */ `
  uniform sampler2D uTex;
  varying vec2 vUv;
  varying float vShade;
  void main() {
    vec4 t = texture2D(uTex, vUv);
    gl_FragColor = vec4(t.rgb * vShade, t.a);
  }
`;

const B_FRAG = /* glsl */ `
  uniform sampler2D uTex;
  uniform vec2 uAnchor;
  uniform float uScale;
  uniform float uHingeUv;
  uniform float uThrow;
  varying vec2 vUv;
  void main() {
    vec2 uv = uAnchor + (vUv - uAnchor) / uScale;
    vec4 t = texture2D(uTex, uv);
    float shade = 1.0 - uThrow * exp(-abs(vUv.x - uHingeUv) * 2.2);
    gl_FragColor = vec4(t.rgb * shade, t.a);
  }
`;

type Gear = { quad: Quad; a: THREE.ShaderMaterial; b: THREE.ShaderMaterial };
// One set of GPU objects per renderer, shared by every fold made on it (a def has no dispose).
const gears = new WeakMap<THREE.WebGLRenderer, Gear>();

function gearFor(renderer: THREE.WebGLRenderer): Gear {
  let g = gears.get(renderer);
  if (!g) {
    const common = { depthTest: false, depthWrite: false, side: THREE.DoubleSide } as const;
    const a = new THREE.ShaderMaterial({
      vertexShader: A_VERT,
      fragmentShader: A_FRAG,
      uniforms: { uTex: { value: null }, uTheta: { value: 0 }, uHinge: { value: 0 }, uSign: { value: 1 } },
      // Premultiplied over: the sheet plus what is behind it, less the sheet's alpha.
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.OneFactor,
      blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
      ...common,
    });
    const b = new THREE.ShaderMaterial({
      vertexShader: FULL_VERT,
      fragmentShader: B_FRAG,
      uniforms: { uTex: { value: null }, uAnchor: { value: new THREE.Vector2(0.5, 0.5) }, uScale: { value: 1 }, uHingeUv: { value: 0.5 }, uThrow: { value: 0 } },
      blending: THREE.NoBlending,
      ...common,
    });
    g = { quad: createQuad(), a, b };
    gears.set(renderer, g);
  }
  return g;
}

const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);

/** The centre of an anchor named `name` on a scene side, as fractions of the box (x from the left, y from the top), or null when the side gives none. */
function anchorOf(side: Side, name: string, box: Box): { x: number; y: number } | null {
  if (side.kind !== "scene") return null;
  const a = side.scene.anchor?.(name);
  if (!a || Array.isArray(a)) return null;
  return { x: (a.x + a.w / 2) / box.w, y: (a.y + a.h / 2) / box.h };
}

/**
 * A physical hand-off: A swings on a hinge like a sheet turning on its edge and B lands on its anchor underneath.
 * A scene side names its places: A's `anchor("fold")` is the hinge (its x, as a box), B's `anchor("land")` is the point B settles onto.
 * A side with no such anchor falls back to the box's middle. The picture is a pure function of p, so a reversed run is the forward one mirrored.
 */
export const fold: HandoffDef = {
  id: "fold",
  dur: DUR,
  create(ctx) {
    const g = gearFor(ctx.renderer);
    const ua = g.a.uniforms as Record<string, { value: unknown }>;
    const ub = g.b.uniforms as Record<string, { value: unknown }>;
    return {
      render({ A, B, p, out, a, b, box }) {
        const x = clamp01(p);
        const hinge = anchorOf(a, "fold", box)?.x ?? 0.5;
        const land = anchorOf(b, "land", box) ?? { x: 0.5, y: 0.5 };
        // The swing eases with the quintic (a long move gets a high-order smooth end, as in the deck study). A turns edge-on at the end.
        const e = EASES.quintic(x);
        // B draws under A from the first moment of the swing; at p = 0 it is hidden, so the output is A alone.
        if (B && x > 0) {
          ub["uTex"]!.value = B;
          (ub["uAnchor"]!.value as THREE.Vector2).set(land.x, 1 - land.y);
          // B settles with an out4 (things arrive on a strong ease-out, as in the deck study). Exactly 1 at p = 1.
          ub["uScale"]!.value = x >= 1 ? 1 : 1 + LAND * (1 - EASES.out4(x));
          ub["uHingeUv"]!.value = hinge;
          ub["uThrow"]!.value = x >= 1 ? 0 : THROW_DARK * Math.sin(Math.PI * e);
          g.quad.draw(ctx.renderer, g.b, out);
        }
        if (A && x < 1) {
          ua["uTex"]!.value = A;
          ua["uTheta"]!.value = (Math.PI / 2) * e;
          ua["uHinge"]!.value = hinge * 2 - 1;
          // The larger side of the sheet swings away from the eye.
          ua["uSign"]!.value = hinge > 0.5 ? 1 : -1;
          g.quad.draw(ctx.renderer, g.a, out);
        }
      },
    };
  },
};
