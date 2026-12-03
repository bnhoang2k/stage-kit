/** src: ITU-R BT.709 luma weights. Used for grain, saturation and the bloom's firefly divide. */
export const LUMA_GLSL = /* glsl */ `
  const vec3 SK_LUMA = vec3(0.2126, 0.7152, 0.0722);
`;

/**
 * Step 3 of the finishing pass, as GLSL: mid-tone grain, triangular dither at 1/255 and a white snap, wherever alpha is above 0.
 * It works on premultiplied display values, so the dither lands on the value the 8-bit canvas stores.
 * The seed is the stage's frame index (never a random call), so a frame is the same pixels every time.
 * Needs LUMA_GLSL first.
 */
export const GRAIN_GLSL = /* glsl */ `
  // src: Jarzynski and Olano, "Hash Functions for GPU Rendering" (JCGT 2020), pcg3d.
  uvec3 skPcg3d(uvec3 v) {
    v = v * 1664525u + 1013904223u;
    v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
    v ^= v >> 16u;
    v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
    return v;
  }

  // rgb: premultiplied display value. a: alpha. grain: the grade's grain. seed: the frame index.
  vec3 skFilm(vec3 rgb, float a, float grain, uint seed) {
    vec3 h = vec3(skPcg3d(uvec3(uvec2(gl_FragCoord.xy), seed))) / 4294967295.0;
    vec3 c = a > 0.0 ? rgb / a : vec3(0.0);
    // Only where the view covers the pixel. With the [0, a] clamp below, a pixel of alpha 0 stays 0 even without
    // this gate: the two guard the page independently.
    if (a > 0.0) {
      // src: a frame-by-frame study of a reference slide deck: grain weighted 1 - |luma - .5|, luma taken after the sRGB encode. One value for all channels; grain is its peak deviation.
      float w = 1.0 - abs(dot(c, SK_LUMA) - 0.5);
      c += grain * w * (h.z * 2.0 - 1.0);
      // src: a frame-by-frame study of a reference slide deck: TPDF dither, two hashes minus 1, over 255. Added to the stored (premultiplied) value.
      float d = (h.x + h.y - 1.0) / 255.0;
      // src: a frame-by-frame study of a reference slide deck: pixels whose channels are all above .9985 (after grain and dither) snap to 1.
      // Clamped to [0, a], so the result stays valid premultiplied data.
      rgb = all(greaterThan(c + d, vec3(0.9985))) ? vec3(a) : clamp(c * a + d, 0.0, a);
    }
    return rgb;
  }
`;
