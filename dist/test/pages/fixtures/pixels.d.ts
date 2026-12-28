/** The canvas's box in window CSS px and its buffer pixels per CSS px on each axis. */
export declare function toBuffer(canvas: HTMLCanvasElement): {
    left: number;
    top: number;
    sx: number;
    sy: number;
};
/** The buffer column and row (row 0 is the bottom, as readPixels counts) of a window CSS point, clamped into the buffer. */
export declare function bufferAt(canvas: HTMLCanvasElement, x: number, y: number): {
    bx: number;
    by: number;
};
/** FNV-1a over a picture's bytes: equal hashes mean equal pictures. */
export declare function hashOf(data: ArrayBufferView): number;
/** The whole drawing buffer, as bytes. */
export declare function readAll(gl: WebGLRenderingContext | WebGL2RenderingContext, canvas: HTMLCanvasElement): Uint8Array;
/** The buffer pixels inside a box in window CSS px, less the outermost 2 on each side, as rows of red values from the bottom up. */
export declare function redsIn(gl: WebGLRenderingContext | WebGL2RenderingContext, canvas: HTMLCanvasElement, b: {
    x: number;
    y: number;
    w: number;
    h: number;
}): number[][];
/** The drawing buffer at a window CSS point as [r, g, b, a], premultiplied, 0 to 255. */
export declare function readPx(gl: WebGLRenderingContext | WebGL2RenderingContext, canvas: HTMLCanvasElement, x: number, y: number): number[];
/** One row of the drawing buffer from window CSS x0 to x1 at window CSS y, as [r, g, b, a] per pixel. Device ratio 1 only: one buffer pixel per CSS px. */
export declare function readRow(gl: WebGLRenderingContext | WebGL2RenderingContext, canvas: HTMLCanvasElement, y: number, x0: number, x1: number): number[][];
