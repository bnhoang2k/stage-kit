import * as THREE from "three";
import type { Box, FadeEdges } from "../types.js";
/** The part of `a` inside `b`; its size is 0 when they do not meet. */
export declare function intersect(a: Box, b: Box): Box;
/** A quad over a box in CSS px. The compositor and the finishing pass's per-view passes draw with it. */
export declare const BOX_VERT = "\n  uniform vec4 uBox;   // x, y, w, h in CSS px\n  uniform vec2 uWin;   // window size in CSS px\n  varying vec2 vPos;   // 0..1 across the box, y down\n  void main() {\n    vPos = position.xy;\n    vec2 css = uBox.xy + position.xy * uBox.zw;\n    gl_Position = vec4(css.x / uWin.x * 2.0 - 1.0, 1.0 - css.y / uWin.y * 2.0, 0.0, 1.0);\n  }\n";
/** A quad over the whole target. */
export declare const FULL_VERT = "\n  varying vec2 vUv;\n  void main() {\n    vUv = position.xy;\n    gl_Position = vec4(position.xy * 2.0 - 1.0, 0.0, 1.0);\n  }\n";
/** Draws one material over a unit quad into a target (null: the canvas), without clearing it. */
export type Quad = {
    draw(renderer: THREE.WebGLRenderer, material: THREE.Material, target: THREE.WebGLRenderTarget | null): void;
    dispose(): void;
};
export declare function createQuad(): Quad;
export type CompositeItem = {
    texture: THREE.Texture;
    box: Box;
    opacity: number;
    radius: number;
    clip: Box | null;
    edges: FadeEdges;
};
/**
 * The box a view's target is drawn over, so its texels land on the frame's pixels one for one, as the browser places a canvas: the origin on
 * a whole frame pixel, the size the target's own when it was sized from this box (`snappedSide`, targets.ts). A box on a fractional pixel, drawn
 * as it is, samples every texel between two and blurs each edge in the picture. A target clamped smaller, or one not yet resized, keeps the box.
 */
export declare function texelBox(box: Box, sx: number, sy: number, tw: number, th: number): Box;
/** A view's fade widths in CSS px for its box as it is this frame, so a share follows the box when it is resized. */
export declare function edgePx(edges: FadeEdges, box: Box): {
    top: number;
    right: number;
    bottom: number;
    left: number;
};
export type Compositor = {
    /** Draws each item over what is already in `frame`, premultiplied. `win` is the CSS size the whole frame covers (`Grid.css`), so the frame's px per CSS px follow from the two. */
    draw(renderer: THREE.WebGLRenderer, frame: THREE.WebGLRenderTarget, items: CompositeItem[], win: {
        w: number;
        h: number;
    }): void;
    dispose(): void;
};
export declare function createCompositor(): Compositor;
