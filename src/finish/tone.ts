import type { Tone } from "../types.js";

/** The `uTone` value of each tone curve. */
export const TONE_ID: Record<Tone, number> = { agx: 0, aces: 1, none: 2 };

/**
 * The tone curves and the sRGB encode, as GLSL. Each curve takes linear light (exposure already applied)
 * and returns linear display light in 0..1.
 */
export const TONE_GLSL = /* glsl */ `
  // src: three r170, src/renderers/shaders/ShaderChunk/tonemapping_pars_fragment.glsl.js, AgXToneMapping
  // (Filament's port of Blender's AgX; minimal sigmoid from iolite-engine.com/blog_posts/minimal_agx_implementation).
  // The form from a frame-by-frame study of a reference slide deck: log2 clamped to [-12.47, 4.03], then a 6th-order sigmoid. Ported as written,
  // minus three's toneMappingExposure multiply: the finishing pass applies exposure before the curve.
  const mat3 SK_SRGB_TO_REC2020 = mat3(
    vec3(0.6274, 0.0691, 0.0164),
    vec3(0.3293, 0.9195, 0.0880),
    vec3(0.0433, 0.0113, 0.8956)
  );
  const mat3 SK_REC2020_TO_SRGB = mat3(
    vec3(1.6605, -0.1246, -0.0182),
    vec3(-0.5876, 1.1329, -0.1006),
    vec3(-0.0728, -0.0083, 1.1187)
  );
  vec3 skAgxContrast(vec3 x) {
    vec3 x2 = x * x;
    vec3 x4 = x2 * x2;
    return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232;
  }
  vec3 skAgx(vec3 color) {
    const mat3 inset = mat3(
      vec3(0.856627153315983, 0.137318972929847, 0.11189821299995),
      vec3(0.0951212405381588, 0.761241990602591, 0.0767994186031903),
      vec3(0.0482516061458583, 0.101439036467562, 0.811302368396859)
    );
    const mat3 outset = mat3(
      vec3(1.1271005818144368, -0.1413297634984383, -0.14132976349843826),
      vec3(-0.11060664309660323, 1.157823702216272, -0.11060664309660294),
      vec3(-0.016493938717834573, -0.016493938717834257, 1.2519364065950405)
    );
    const float minEv = -12.47393;
    const float maxEv = 4.026069;
    color = SK_SRGB_TO_REC2020 * color;
    color = inset * color;
    color = max(color, 1e-10);
    color = log2(color);
    color = (color - minEv) / (maxEv - minEv);
    color = clamp(color, 0.0, 1.0);
    color = skAgxContrast(color);
    color = outset * color;
    color = pow(max(vec3(0.0), color), vec3(2.2));
    color = SK_REC2020_TO_SRGB * color;
    return clamp(color, 0.0, 1.0);
  }

  // src: Krzysztof Narkowicz, "ACES Filmic Tone Mapping Curve" (2016), the fit x(2.51x + 0.03) / (x(2.43x + 0.59) + 0.14).
  vec3 skAces(vec3 x) {
    return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
  }

  // uTone: 0 AgX, 1 ACES, 2 none.
  vec3 skTone(vec3 c, int tone) {
    if (tone == 0) return skAgx(c);
    if (tone == 1) return skAces(c);
    return clamp(c, 0.0, 1.0);
  }

  // src: IEC 61966-2-1 (sRGB), the piecewise encode.
  vec3 skEncodeSRGB(vec3 c) {
    c = max(c, 0.0);
    return mix(pow(c, vec3(1.0 / 2.4)) * 1.055 - 0.055, c * 12.92, step(c, vec3(0.0031308)));
  }
`;
