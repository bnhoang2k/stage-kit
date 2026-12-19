import * as THREE from "three";
import type { Box, Vec3 } from "../types.js";
import type { ViewCamera } from "../stage/camera.js";
import type { TargetCaps } from "../stage/targets.js";
/**
 * What a guest (paint-kit) receives from the stage for one view.
 *
 * Source of truth: paint-kit's host mode, as paint-kit defines it. This type is a structural copy: stage-kit never imports paint-kit
 * at runtime, and paint-kit never imports stage-kit. When the two disagree, paint-kit's spec wins and this type changes.
 *
 * - `framebuffer` is the guest's own layer for this view, in buffer px, `rect` and `size` being the whole of it. The stage composites it
 *   over the scene after the guest has drawn. Float path: half-float, draw linear light, premultiplied. 8-bit path (no float colour
 *   buffers): plain RGBA8, draw premultiplied "display" values (a paint-kit host-mode rule); the stage decodes them to linear when it composites.
 *   The guest can tell the two apart with `gl.getFramebufferAttachmentParameter(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.FRAMEBUFFER_ATTACHMENT_COMPONENT_TYPE)`.
 * - `dpr` is buffer px per CSS px of this layer, `rect.w / surfaceRect.w`. It is read from the layer, not computed from the page ratio: the
 *   layer's side is rounded up to whole pixels and capped by the device's texture size, so `rect.w = surfaceRect.w * dpr` holds by this definition.
 * - `quality` is 0 to 1 (the governor's render scale `q`).
 * - Every field reads live: the stage may resize the layer or move the camera between frames. Read them in `draw`, not once.
 */
export type PaintHostShape = {
    gl: WebGL2RenderingContext;
    framebuffer: WebGLFramebuffer;
    rect: {
        x: number;
        y: number;
        w: number;
        h: number;
    };
    size: {
        w: number;
        h: number;
    };
    dpr: number;
    /** The surface's box in CSS px. */
    surfaceRect: Box;
    pointerElement: HTMLElement;
    camera: {
        eye: Vec3;
        inverseViewProjection: Float32Array;
        model: Float32Array;
    };
    quality: number;
};
/** What a guest returns: the stage calls `draw` with its own `t` (seconds) from inside the view's guarded span, after the scene's render. */
export type Painter = {
    draw(t: number): void;
    dispose?(): void;
};
/** Makes a guest's painter once the stage can give it a host. paint-kit's `paint(host, opts)` has this shape. */
export type GuestMake = (host: PaintHostShape) => Painter;
/** What `paintHost` reads from a view. The stage supplies it. */
export type HostView = {
    renderer: THREE.WebGLRenderer;
    element: HTMLElement;
    /** The guest layer's target, allocated and bound before the guest draws. */
    layer(): THREE.WebGLRenderTarget;
    camera(): ViewCamera;
};
/** Builds the host a guest receives for one view. `opts.model` is the model matrix of the surface it paints (identity when standalone). */
export declare function paintHost(view: HostView, opts: {
    model: Float32Array;
}): PaintHostShape;
export type GuestLayer = {
    /** Sizes the layer to w x h, binds it and clears it to transparent. Returns its target. */
    begin(renderer: THREE.WebGLRenderer, w: number, h: number): THREE.WebGLRenderTarget;
    /** Draws the layer over what `into` holds, premultiplied "over". */
    over(renderer: THREE.WebGLRenderer, into: THREE.WebGLRenderTarget): void;
    /** The layer's target, null before the first `begin`. */
    readonly target: THREE.WebGLRenderTarget | null;
    dispose(): void;
};
/** One guest layer for a view: half-float on the float path, plain RGBA8 on the 8-bit path, so a guest never writes into SRGB8_ALPHA8. */
export declare function createGuestLayer(caps: TargetCaps, owner: string): GuestLayer;
