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

/** FNV-1a over a picture's bytes: equal hashes mean equal pictures. */
export function hashOf(data: ArrayBufferView): number {
  let h = 0x811c9dc5;
  for (const b of new Uint8Array(data.buffer, data.byteOffset, data.byteLength)) h = Math.imul(h ^ b, 0x01000193);
  return h >>> 0;
}

/** The whole drawing buffer, as bytes. */
export function readAll(gl: WebGLRenderingContext | WebGL2RenderingContext, canvas: HTMLCanvasElement): Uint8Array {
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  const out = new Uint8Array(canvas.width * canvas.height * 4);
  gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, out);
  return out;
}

/** The buffer pixels inside a box in window CSS px, less the outermost 2 on each side, as rows of red values from the bottom up. */
export function redsIn(gl: WebGLRenderingContext | WebGL2RenderingContext, canvas: HTMLCanvasElement, b: { x: number; y: number; w: number; h: number }): number[][] {
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  const m = toBuffer(canvas);
  const x0 = Math.ceil((b.x - m.left) * m.sx) + 2;
  const w = Math.floor((b.x + b.w - m.left) * m.sx) - 2 - x0;
  const top = Math.ceil((b.y - m.top) * m.sy) + 2;
  const end = Math.floor((b.y + b.h - m.top) * m.sy) - 2;
  const out = new Uint8Array(4 * w * (end - top));
  gl.readPixels(x0, canvas.height - end, w, end - top, gl.RGBA, gl.UNSIGNED_BYTE, out);
  return Array.from({ length: end - top }, (_, y) => Array.from({ length: w }, (_, x) => out[4 * (y * w + x)] as number));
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
