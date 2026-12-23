import type * as T from "three";
import { type SignName } from "./lifesigns.js";
type V = [number, number, number];
/** A hash of two whole numbers, 0 to 1 (integer arithmetic, the same on every machine). */
export declare function lifeHash(i: number, salt: number): number;
/** What a surface is made of: the shader (life.ts) wears each its own way. */
export declare const KIND: {
    readonly paint: 0;
    readonly wood: 1;
    readonly iron: 2;
    readonly cloth: 3;
    readonly leaf: 4;
    readonly stone: 5;
    readonly print: 6;
};
/** A surface: colour (sRGB), roughness, metalness, kind, its own glow (linear, over the colour), and its picture on the sign atlas. */
export type Skin = {
    c: number;
    r?: number;
    m?: number;
    k?: keyof typeof KIND;
    g?: number;
    uv?: SignName;
};
/** Collects pieces into one non-indexed geometry: position, normal, uv, colour, `sk` (rough, metal, glow, kind) and `lp` (the piece's own
 * place in metres, its long side first, which the wood's grain and the wear read). */
export declare class Kit {
    readonly pos: number[];
    readonly nrm: number[];
    readonly uv: number[];
    readonly col: number[];
    readonly sk: number[];
    readonly lp: number[];
    private stack;
    private n;
    readonly THREE: typeof T;
    constructor(THREE: typeof T);
    get m(): T.Matrix4;
    /** The next number of this kit's own run, 0 to 1. */
    h(): number;
    /** Runs f with everything it puts moved to p, turned by r (XYZ) and scaled. */
    in(p: V, r: V, f: () => void, s?: number | V): void;
    put(g: T.BufferGeometry, s: Skin, p?: V, r?: V, shade?: (v: T.Vector3) => number): void;
    /** A box with chamfered edges (44 triangles). Its middle at p. */
    box(size: V, p: V, s: Skin, r?: V, bevel?: number): void;
    cyl(r0: number, r1: number, h: number, p: V, s: Skin, r?: V, seg?: number): void;
    /** A turned shape from its outline [radius, height]. */
    turn(outline: [number, number][], p: V, s: Skin, seg?: number, shade?: (v: T.Vector3) => number): void;
    /** A round bar along points. */
    bar(pts: V[], rad: number, s: Skin, seg?: number, smooth?: boolean): void;
    /** A flat picture, w by h, facing +z, its middle at p. */
    card(w: number, h: number, p: V, s: Skin, r?: V): void;
    /** One leaf: two faces folded on the midrib, its stalk at p, pointing along d; `up` is the side it shows. */
    leaf(p: V, d: V, up: V, len: number, wide: number, c: T.Color, k: number, rough?: number): void;
    geometry(): T.BufferGeometry;
}
/** A box whose twelve edges and eight corners are cut by b. */
export declare function chamfer(THREE: typeof T, size: V, b: number): T.BufferGeometry;
export type Shop = {
    fascia: SignName;
    window: SignName;
    c: number;
    lit: number;
    door: boolean;
};
/** What a piece of the plan is. */
export type LifeKind = "shop" | "awning" | "sign" | "bicycle" | "crate" | "fruit" | "crates" | "barrel" | "sack" | "pot" | "trough" | "chair" | "chairs" | "table" | "cart" | "bollard" | "aboard" | "postbox" | "railings" | "lamp" | "wallLamp" | "boat" | "shed" | "butt" | "van" | "tree" | "festoon" | "washing" | "ivy" | "weed" | "drift" | "poster" | "ring" | "ladder" | "lifebuoy" | "bucket" | "broom" | "bottles" | "basket" | "cable" | "cover" | "grate" | "handrail" | "meter" | "mat" | "plank" | "bush" | "rope";
/** The parts a piece needs beyond its kind: a width or length, a height, a colour, a sign, a shop. */
export type LifeArgs = {
    w?: number;
    h?: number;
    c?: number;
    c2?: number;
    sign?: SignName;
    shop?: Shop;
    n?: number;
    g?: number;
};
/** Puts one piece at the kit's place, in metres. */
export declare function draw(k: Kit, kind: LifeKind, a: LifeArgs): void;
export {};
