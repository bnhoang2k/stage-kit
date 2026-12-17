import type * as T from "three";
import type { Skin } from "./surfaces.js";
export type Fold = {
    form: "plane" | "boat" | "half";
    k: number;
};
export declare const LEN = 1.294;
export declare const clamp01: (x: number) => number;
export declare const ease: (t: number, a: number, b: number) => number;
export type Paper = {
    group: T.Group;
    set(f: Fold): void;
    tint(hex: number): void;
    dispose(): void;
};
/** With a `skin` the sheet shows its two pictures (the written side up) and no drawn creases. */
export declare function makePaper(THREE: typeof T, skin?: Skin): Paper;
