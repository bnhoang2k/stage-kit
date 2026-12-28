/**
 * The grade's `light` step: contrast, saturation and split on linear light, after exposure and before the tone curve. The
 * shader code and `lightGrade` are one formula, kept side by side so a test can work out what the shader should draw.
 */
import type { Grade, Vec3 } from "../types.js";
import { LUMA } from "./grain.js";

/**
 * `vec3 skLight(vec3 c, vec3 csk)`, csk = (contrast, saturation, split).
 * Contrast bends the luminance about 0.16 and scales the colour with it, the gain held to 0.45..1.5 so black and bright
 * lamps do not run away. Split tints the shade blue and the light amber. At (1, 1, 0) it returns c.
 * Needs LUMA_GLSL first.
 */
export const LIGHT_GLSL = /* glsl */ `
  vec3 skLight(vec3 c, vec3 csk) {
    float l = max(dot(c, SK_LUMA), 1e-5);
    float n = l * clamp(pow(l / 0.16, csk.x - 1.0), 0.45, 1.5);
    c = max(mix(vec3(l), c, csk.y), 0.0) * (n / l);
    float k = smoothstep(0.03, 0.5, n);
    return c * mix(vec3(1.0), mix(vec3(0.8, 0.96, 1.24), vec3(1.09, 1.0, 0.88), k), csk.z);
  }
`;

const SHADE: Vec3 = [0.8, 0.96, 1.24];
const LIT: Vec3 = [1.09, 1, 0.88];

/** `skLight` on the CPU. */
export function lightGrade(rgb: Vec3, g: Grade["light"]): Vec3 {
  const l = Math.max(rgb[0] * LUMA[0] + rgb[1] * LUMA[1] + rgb[2] * LUMA[2], 1e-5);
  const n = l * Math.min(Math.max(Math.pow(l / 0.16, g.contrast - 1), 0.45), 1.5);
  const t = Math.min(Math.max((n - 0.03) / (0.5 - 0.03), 0), 1);
  const k = t * t * (3 - 2 * t);
  // mix(x, y, a) written as GLSL defines it, x(1 - a) + ya, so the defaults give back the input exactly.
  const mix = (x: number, y: number, a: number): number => x * (1 - a) + y * a;
  return rgb.map((v, i) => Math.max(mix(l, v, g.saturation), 0) * (n / l) * mix(1, mix(SHADE[i]!, LIT[i]!, k), g.split)) as Vec3;
}
