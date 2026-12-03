import type * as T from "three";
import { type Coded } from "./coded.js";
export type Surface = {
    /** `code`: worked out per pixel in three.js (coded.ts), the default for every place after the desk (a deliberate choice). */
    maker: "temporary" | "paint-kit" | "plain" | "code";
    code?: Coded;
    /** The picture set, `<file>_color`, `<file>_normal`, `<file>_rough`, in bars/02-letter/surfaces. */
    file?: string;
    /** How many metres one picture covers. The models carry texture coordinates in metres. */
    metres?: number;
    tint?: number;
    bumps?: number;
    rough?: number;
    metal?: number;
};
export declare const SURFACES: Record<string, Surface>;
export declare const PAPER: {
    readonly maker: "paint-kit";
    readonly front: "paper_written";
    readonly back: "paper_blank";
};
export type Skin = {
    front: T.Texture;
    back: T.Texture;
};
export type Pictures = {
    of(name: string): T.MeshStandardMaterial;
    paper: Skin;
};
/** Loads every picture once and makes one material for each surface name. */
export declare function loadSurfaces(THREE: typeof T): Promise<Pictures>;
