import type * as THREE from "three";

/** One view target read back whole: `data` holds RGBA per pixel, row 0 at the bottom (GL order). Values are the target's own, so a float target can hold above 1. */
export type TargetRead = { w: number; h: number; float: boolean; data: Float32Array };

/**
 * Reads a render target as it is before the finishing pass (no grade, grain or dither), so two reads of the same picture are equal.
 * A float target is read as floats; an 8-bit target as bytes divided by 255. Test hook only: `readPixels` stalls the GPU, so the live path never calls it.
 */
export function readTarget(renderer: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget, float: boolean): TargetRead {
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const props = renderer.properties.get(target) as { __webglFramebuffer?: WebGLFramebuffer };
  const { width: w, height: h } = target;
  const data = new Float32Array(w * h * 4);
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, props.__webglFramebuffer ?? null);
  if (float) gl.readPixels(0, 0, w, h, gl.RGBA, gl.FLOAT, data);
  else {
    const bytes = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
    for (let i = 0; i < bytes.length; i++) data[i] = (bytes[i] as number) / 255;
  }
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
  return { w, h, float, data };
}
