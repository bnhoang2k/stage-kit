import * as THREE from "three";
import type { GrainDepth } from "../types.js";
export type TargetCaps = {
    /** Float colour buffers work: targets are half-float. Otherwise 8-bit. */
    float: boolean;
    /** MSAA samples for view targets: 4 where multisampled float buffers work, else 0. */
    samples: number;
    /** Largest side a texture, a renderbuffer and the viewport all allow: the smallest of MAX_TEXTURE_SIZE, MAX_RENDERBUFFER_SIZE and MAX_VIEWPORT_DIMS. */
    maxSize: number;
};
/**
 * Buffer pixels per CSS pixel for a window of `width` x `height` CSS px: the device's own ratio, whatever the window's size.
 * `gpu`, when given, holds the canvas (`width` x `canvasHeight` CSS px, the margin included) within `side` buffer px on each side, the GPU's
 * largest texture, renderbuffer and viewport side (`TargetCaps.maxSize`): a drawing buffer past it is quietly shrunk by the browser, and the
 * views would land in the wrong place. The frame target and every view target are no larger than the canvas's side.
 */
export declare function pixelRatioFor(width: number, height: number, dpr: number, gpu?: {
    side: number;
    canvasHeight: number;
}): number;
/**
 * The buffer px per CSS px a scene sizes its own side targets at (`ctx.pixelRatio()`). Left out (no valid `maxRatio`), the stage's ratio, the one
 * its view target is sized at. A scene that declares `maxRatio` draws an older canvas's buffer and resamples it into its view (a ported scene whose
 * old canvas drew at min(2, devicePixelRatio)): it gets `maxRatio` capped at the device's own ratio, not at the stage's, which
 * the GPU's largest side may hold lower (a 4400 px wide dpr-2 window on a GPU whose largest side is 8192: 1.86). Its view target stays at the stage's ratio, so a dpr-3 phone keeps
 * the old canvas's 2x buffer resampled once into a 3x view.
 */
export declare function sceneRatioFor(stageRatio: number, deviceRatio: number, maxRatio?: number): number;
/**
 * The format of a view's own target. A scene that declares `resample` draws its picture into a side target of its own and only resamples it into
 * its view's target with one quad over the whole box. On a stage with float targets that view's target is 8-bit sRGB (SRGB8_ALPHA8), single-sample
 * and has no depth or stencil: a quad of one sample per pixel resolves to itself, and 8 bits sRGB-encoded hold the picture to within the 1/255 the
 * 8-bit canvas stores (the dither moves a pixel by at most 2/255 against a half-float target), so the frame skips the multisampled half-float
 * buffer, its resolve and its depth (this cuts the frame's cost). Light above 1.0 does not pass such a target, so
 * its view has no bloom. On a stage with no float targets every target is 8-bit and single-sample already, and the view keeps its depth: a scene
 * draws its picture straight into its view's target there (a ported scene does).
 */
export declare function viewFormat(caps: TargetCaps, resample?: boolean): {
    caps: TargetCaps;
    depth: boolean;
};
/** Probes once what the device can do. Logs the result once. */
export declare function detectCaps(renderer: THREE.WebGLRenderer): TargetCaps;
/**
 * A render target in the stage's format. `owner` tags it with the view that holds it. `depthTexture` (with depth): the depth and stencil
 * land in a readable texture (`target.depthTexture`, DEPTH24_STENCIL8, the multisampled buffer's own format so the resolve copies it) in
 * place of a renderbuffer. A multisampled target then resolves depth only: the stencil stays in the multisampled buffer.
 */
export declare function makeTarget(w: number, h: number, caps: TargetCaps, opts?: {
    depth?: boolean | undefined;
    samples?: number | undefined;
    owner?: string | undefined;
    plain?: boolean | undefined;
    depthTexture?: boolean | undefined;
}): THREE.WebGLRenderTarget;
/** `grainDepth` checked: finite metres with `to` above `from` (and `from` at least 0), `amount` within 0 to 1. Throws with the reason otherwise. */
export declare function checkGrainDepth(g: GrainDepth, id: string): GrainDepth;
/**
 * The finishing pass's grain multiplier for one pixel, as `FILM_FRAG` computes it (for tests and checks): each of the 3 x 3 depth samples
 * (0 to 1, the depth buffer's own values) is turned into view-space metres with the camera's `near` and `far`, classed far by
 * smoothstep(from, to, metres), the nine classes averaged, then mix(1, amount, average).
 */
export declare function grainDepthFactor(samples: readonly number[], near: number, far: number, g: GrainDepth): number;
/** Where the canvas, the frame target and every CSS box land, in whole pixels. One `gridFor` makes all of it, so no two places round a size apart. */
export type Grid = {
    /** The canvas in buffer px. */
    canvas: {
        w: number;
        h: number;
    };
    /** The canvas in CSS px: exactly its buffer px over the ratio, so one buffer pixel covers one device pixel. At a fractional ratio this is up to a pixel under the window's size. */
    css: {
        w: number;
        h: number;
    };
    /** The margin above the window, CSS px, on a whole buffer pixel: the canvas starts this far above the window. */
    lead: number;
    /** The frame target in px: the canvas at the render scale. */
    frame: {
        w: number;
        h: number;
    };
    /** Frame px per CSS px, across and down. They differ a little once the render scale rounds the frame's sides. */
    sx: number;
    sy: number;
};
/** The grid of a window of `width` x `height` CSS px with `margin` above and below, at `pr` buffer px per CSS px and render scale `scale`. */
export declare function gridFor(width: number, height: number, margin: number, pr: number, scale: number, caps: TargetCaps): Grid;
/**
 * The pixels a box's side covers once it is snapped to whole pixels, as the browser snaps a box: from `round(start)` to `round(start + size)`,
 * in buffer px (`pr`: buffer px per CSS px, the render scale included). A target this size lands texel for pixel (composite.ts `texelBox`);
 * `ceil(size)` would add a row or column whenever the box's start and size are both fractional. Clamped as `clampSide` clamps.
 */
export declare function snappedSide(start: number, size: number, pr: number, caps: TargetCaps): number;
/** A whole number of pixels, at least 1, at most the device's texture side. */
export declare function clampSide(v: number, caps: TargetCaps): number;
