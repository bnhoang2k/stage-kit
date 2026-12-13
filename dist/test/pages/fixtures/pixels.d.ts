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
/** The drawing buffer at a window CSS point as [r, g, b, a], premultiplied, 0 to 255. */
export declare function readPx(gl: WebGLRenderingContext | WebGL2RenderingContext, canvas: HTMLCanvasElement, x: number, y: number): number[];
/** One row of the drawing buffer from window CSS x0 to x1 at window CSS y, as [r, g, b, a] per pixel. Device ratio 1 only: one buffer pixel per CSS px. */
export declare function readRow(gl: WebGLRenderingContext | WebGL2RenderingContext, canvas: HTMLCanvasElement, y: number, x0: number, x1: number): number[][];
