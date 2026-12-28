/**
 * Reads a render target as it is before the finishing pass (no grade, grain or dither), so two reads of the same picture are equal.
 * A float target is read as floats; an 8-bit target as bytes divided by 255. Test hook only: `readPixels` stalls the GPU, so the live path never calls it.
 */
export function readTarget(renderer, target, float) {
    const gl = renderer.getContext();
    const props = renderer.properties.get(target);
    const { width: w, height: h } = target;
    const data = new Float32Array(w * h * 4);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, props.__webglFramebuffer ?? null);
    if (float)
        gl.readPixels(0, 0, w, h, gl.RGBA, gl.FLOAT, data);
    else {
        const bytes = new Uint8Array(w * h * 4);
        gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
        for (let i = 0; i < bytes.length; i++)
            data[i] = bytes[i] / 255;
    }
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
    return { w, h, float, data };
}
