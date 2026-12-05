import * as THREE from "three";
import type { Box } from "../types.js";
import type { Quad } from "../stage/composite.js";
/**
 * Step 1 of the finishing pass: a bloom pyramid, built once per blooming view, one view at a time on the same targets.
 *
 * Down: level 0 (half size) thresholds the frame inside the view's rect, its sources clamped against fireflies; then
 * 5 more levels, each half the last, with a 13-tap filter. Up: from the smallest level, each level is a 9-tap tent of
 * the one below it plus its own down level times the view's level weight.
 *
 * The clip: every pass of a view's pyramid is scissored to that view's on-screen rect, every target is cleared first,
 * and the level 0 taps are clamped inside the rect. So only the view's own light enters its pyramid, its glow stays
 * inside its rect, and the finishing pass adds it to that view alone. A lamp in one view never glows into another.
 *
 * Radius: in 0..1, how far up the 6 levels a view's glow reaches. Level i (0 the finest) has weight
 * clamp(radius * 6 - i, 0, 1): radius 1 gives every level full weight, 1/6 only the finest, 0 none.
 * The finishing pass divides the sum by the view's total weight, so strength 1 adds the light above the
 * threshold once, whatever the radius.
 */
/** src: a frame-by-frame study of a reference slide deck: it blurs across 6 octaves (13-tap down, 9-tap tent up). */
export declare const LEVELS = 6;
/** Level weights for a radius (see the header). */
export declare function levelWeights(radius: number): number[];
/** The 9-tap tent over `s` at `uv`, `t` one texel of `s`. Shared with the finishing pass's last upsample. */
export declare const TENT_GLSL = "\n  vec3 skTent9(sampler2D s, vec2 uv, vec2 t) {\n    vec3 o = texture2D(s, uv).rgb * 4.0;\n    o += (texture2D(s, uv + vec2(t.x, 0.0)).rgb + texture2D(s, uv - vec2(t.x, 0.0)).rgb + texture2D(s, uv + vec2(0.0, t.y)).rgb + texture2D(s, uv - vec2(0.0, t.y)).rgb) * 2.0;\n    o += texture2D(s, uv + t).rgb + texture2D(s, uv - t).rgb + texture2D(s, uv + vec2(t.x, -t.y)).rgb + texture2D(s, uv + vec2(-t.x, t.y)).rgb;\n    return o / 16.0;\n  }\n";
/** One view as the bloom sees it: the part of its box on screen (CSS px), its threshold and its level weights. */
export type BloomView = {
    rect: Box;
    threshold: number;
    weights: number[];
};
export type Bloom = {
    /** Builds this view's pyramid. Returns the finest up level, valid until the next call, or null when the view does not bloom. */
    run(renderer: THREE.WebGLRenderer, frame: THREE.WebGLRenderTarget, view: BloomView, win: {
        w: number;
        h: number;
    }): THREE.WebGLRenderTarget | null;
    /** How many view pyramids have been built. */
    readonly runs: number;
    dispose(): void;
};
export declare function createBloom(quad: Quad): Bloom;
