// The one window-to-buffer mapping every fixture read uses. The riding canvas is the window plus a margin above and below, and starts
// `margin` CSS px above the window's top, so a window CSS point is read against the canvas's own box as it sits now (after a scroll
// with no frame, too), never against the window. A fixture reads the drawing buffer only through these functions.

/** The canvas's box in window CSS px and its buffer pixels per CSS px on each axis. */
export function toBuffer(canvas: HTMLCanvasElement): { left: number; top: number; sx: number; sy: number } {
  const r = canvas.getBoundingClientRect();
  return { left: r.left, top: r.top, sx: canvas.width / r.width, sy: canvas.height / r.height };
}

/** The buffer column and row (row 0 is the bottom, as readPixels counts) of a window CSS point, clamped into the buffer. */
export function bufferAt(canvas: HTMLCanvasElement, x: number, y: number): { bx: number; by: number } {
  const m = toBuffer(canvas);
  return {
    bx: Math.min(canvas.width - 1, Math.max(0, Math.floor((x - m.left) * m.sx))),
    by: Math.min(canvas.height - 1, Math.max(0, canvas.height - 1 - Math.floor((y - m.top) * m.sy))),
  };
}

/** The drawing buffer at a window CSS point as [r, g, b, a], premultiplied, 0 to 255. */
export function readPx(gl: WebGLRenderingContext | WebGL2RenderingContext, canvas: HTMLCanvasElement, x: number, y: number): number[] {
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  const { bx, by } = bufferAt(canvas, x, y);
  const out = new Uint8Array(4);
  gl.readPixels(bx, by, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, out);
  return Array.from(out);
}

/** One row of the drawing buffer from window CSS x0 to x1 at window CSS y, as [r, g, b, a] per pixel. Device ratio 1 only: one buffer pixel per CSS px. */
export function readRow(gl: WebGLRenderingContext | WebGL2RenderingContext, canvas: HTMLCanvasElement, y: number, x0: number, x1: number): number[][] {
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  const n = x1 - x0;
  const { bx, by } = bufferAt(canvas, x0, y);
  const out = new Uint8Array(n * 4);
  gl.readPixels(bx, by, n, 1, gl.RGBA, gl.UNSIGNED_BYTE, out);
  return Array.from({ length: n }, (_, i) => Array.from(out.subarray(i * 4, i * 4 + 4)));
}
