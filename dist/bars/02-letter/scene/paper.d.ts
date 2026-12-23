import type * as T from "three";
import type { Skin } from "./surfaces.js";
import { type Ground, type PaperU } from "./realpaper.js";
/** `bend` (`?look=real` only): how a loose sheet bends in the air: `cup` how deep, about the line at `turn` (radians, from the sheet's
 * width), `wave` a second, shorter bend, `limp` how far it has lost its spring (wet, on the water). `open`: how far a folded plane has
 * fallen open (1: flat). */
export type Fold = {
    form: "plane" | "boat" | "half";
    k: number;
    bend?: {
        cup: number;
        turn: number;
        wave: number;
        limp?: number;
    };
    open?: number;
};
export declare const LEN = 1.294;
export declare const clamp01: (x: number) => number;
export declare const ease: (t: number, a: number, b: number) => number;
/** Under `?look=real` only (realpaper.ts): `u`, the sheet's own uniforms; `points`, where it is now, in its own frame; `shade`, the shade it
 * lays on a plane under it. */
export type Paper = {
    group: T.Group;
    set(f: Fold): void;
    tint(hex: number): void;
    dispose(): void;
    u?: PaperU;
    points?(): Float32Array;
    shade?(g: Ground | null, pos: Float32Array, m: T.Matrix4, size: number): void;
};
/** With a `skin` the sheet shows its two pictures (the written side up) and no drawn creases. `real`: the fine, bent sheet of
 * `?look=real` (realpaper.ts). */
export declare function makePaper(THREE: typeof T, skin?: Skin, real?: boolean): Paper;
