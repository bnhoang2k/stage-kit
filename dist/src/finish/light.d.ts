/**
 * The grade's `light` step: contrast, saturation and split on linear light, after exposure and before the tone curve. The
 * shader code and `lightGrade` are one formula, kept side by side so a test can work out what the shader should draw.
 */
import type { Grade, Vec3 } from "../types.js";
/**
 * `vec3 skLight(vec3 c, vec3 csk)`, csk = (contrast, saturation, split).
 * Contrast bends the luminance about 0.16 and scales the colour with it, the gain held to 0.45..1.5 so black and bright
 * lamps do not run away. Split tints the shade blue and the light amber. At (1, 1, 0) it returns c.
 * Needs LUMA_GLSL first.
 */
export declare const LIGHT_GLSL = "\n  vec3 skLight(vec3 c, vec3 csk) {\n    float l = max(dot(c, SK_LUMA), 1e-5);\n    float n = l * clamp(pow(l / 0.16, csk.x - 1.0), 0.45, 1.5);\n    c = max(mix(vec3(l), c, csk.y), 0.0) * (n / l);\n    float k = smoothstep(0.03, 0.5, n);\n    return c * mix(vec3(1.0), mix(vec3(0.8, 0.96, 1.24), vec3(1.09, 1.0, 0.88), k), csk.z);\n  }\n";
/** `skLight` on the CPU. */
export declare function lightGrade(rgb: Vec3, g: Grade["light"]): Vec3;
