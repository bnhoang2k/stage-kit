import type * as T from "three";
import type { CoastLight } from "./coast.js";
import type { BrookMirrorU } from "./coastlook.js";
type V = [number, number, number];
/** The real look's day: the sun is already on the sea's side as the boat comes out, so the arch and the boat are lit; then a gold evening ahead over
 * the sea, and a rose and blue dusk at the door. */
export declare const REAL_DAY: readonly CoastLight[];
type SkyU = {
    uZ: {
        value: unknown;
    };
    uH: {
        value: unknown;
    };
    uG: {
        value: unknown;
    };
    uD: {
        value: unknown;
    };
    uHz: {
        value: unknown;
    };
    uSC: {
        value: T.Color;
    };
    uSunK: {
        value: number;
    };
    uCl: {
        value: T.Vector4;
    };
};
export type RealSky = {
    update(camera: T.Object3D, disc: T.Mesh, time: number): void;
    u: SkyU;
    mesh: T.Mesh;
};
/** Puts the real sky on the code's dome, sharing its colours (the day's, set by coast.ts at()). `haze`: the coast's fog colour. */
export declare function realSky(THREE: typeof T, dome: T.Mesh, haze: T.Color): RealSky;
/** The real sea's swells, as coded.ts WAVES but a third as high: the letter and the camera are that much smaller. */
export declare const REAL_WAVES: readonly [number, number, number, number, number][];
export declare function realSeaHeight(x: number, z: number, t: number): number;
/** The letter on the real swell: as coast.ts onSwell, with these waves; it tips with the water under its own length. */
export declare function onRealSwell(p: T.Vector3, q: T.Quaternion, time: number, k: number, THREE: typeof T): number;
/** Lets the lane's water go toward the culvert's outlet, so the coast's one water shows there from inside to out with no line between:
 * the town's picture keeps its share in alpha (take.ts layer). */
export declare function fadePipeWater(THREE: typeof T, m: T.Material): void;
export type RealWater = {
    mesh: T.Mesh;
    update(camera: T.PerspectiveCamera, t: number, time: number, k: number, day: {
        sun: T.Color;
        amb: T.Color;
    }): void;
};
/** The one water. `height`: the coast's height map (kitcoast.ts skyMap), its bed. `sky`: the dome's uniforms. */
export declare function realWater(THREE: typeof T, height: {
    tex: T.Texture;
    rect: T.Vector4;
}, mirror: BrookMirrorU, sky: SkyU): RealWater;
/** How much of the real swell the letter rides at road time t, at z. */
export declare const realSwellShare: (t: number, z: number) => number;
export type { V };
