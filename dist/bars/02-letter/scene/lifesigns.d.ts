import type * as T from "three";
/** Each picture's place on the canvas, pixels from its top left: x, y, width, height. */
declare const CELLS: {
    readonly white: readonly [0, 0, 64, 64];
    readonly bakery: readonly [0, 128, 1024, 112];
    readonly books: readonly [0, 256, 1024, 112];
    readonly chandler: readonly [0, 384, 1024, 112];
    readonly teas: readonly [0, 512, 1024, 112];
    readonly winBread: readonly [0, 640, 768, 448];
    readonly winBooks: readonly [0, 1104, 768, 448];
    readonly winGoods: readonly [0, 1568, 768, 448];
    readonly signLoaf: readonly [1040, 128, 240, 216];
    readonly signBook: readonly [1296, 128, 240, 216];
    readonly signAnchor: readonly [1552, 128, 240, 216];
    readonly signCup: readonly [1040, 360, 240, 216];
    readonly doorGlass: readonly [1296, 360, 200, 280];
    readonly collection: readonly [1520, 360, 96, 128];
    readonly chalk: readonly [784, 640, 256, 364];
    readonly chalk2: readonly [1056, 656, 256, 364];
    readonly poster1: readonly [784, 1104, 240, 340];
    readonly poster2: readonly [1040, 1104, 240, 340];
    readonly poster3: readonly [1296, 1104, 240, 340];
    readonly poster4: readonly [1552, 1104, 240, 340];
    readonly manhole: readonly [1344, 656, 256, 256];
    readonly grate: readonly [1616, 656, 256, 192];
};
export type SignName = keyof typeof CELLS;
/** The same as texture coordinates (the picture loads flipped): u0, v0, du, dv, a pixel inside each cell. */
export declare const SIGN_UV: Record<SignName, readonly [number, number, number, number]>;
export declare function signPicture(THREE: typeof T): T.Texture;
export {};
