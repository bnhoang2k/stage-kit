import type * as T from "three";
import type { Pictures } from "./surfaces.js";
import { type WaterLight } from "./coded.js";
import { Set3 } from "./set.js";
import { type V } from "./route.js";
export type CoastLight = {
    zen: number;
    hor: number;
    glow: number;
    sun: V;
    sunCol: number;
    sunI: number;
    sky: number;
    ground: number;
    hemiI: number;
    fog: number;
    near: number;
    far: number;
    lamps: number;
};
/** The day's table with its first moment (the coast as the boat comes out of the culvert) changed to a look's own morning (look.ts `coast`). */
export declare const coastDay: (first: Partial<CoastLight>) => readonly CoastLight[];
/** The coast's light on its water at day d (coded.ts WaterLight): the dome's colours, the sun, the sky's light (the hemisphere's sky
 * times its intensity, and the environment's horizon times its intensity), all over pi as three.js's diffuse takes them. */
export declare function waterLight(THREE: typeof T, d: number, envI: number, out: WaterLight, day: readonly CoastLight[]): WaterLight;
export declare function newWaterLight(THREE: typeof T): WaterLight;
/** The ground's height: banks either side of the stream, a beach that runs down under the sea. */
export declare function ground(x: number, z: number): number;
/** From here the camera has passed the brook's mouth and looks back at it only from the sea: the brook is its own held water again. */
export declare const BROOK_HELD = 31.8;
/** What the kit coast (kitcoast.ts) works on: the sky's dome, the sun's disc, how bright the evening's lamps are now (its panes' glow), and
 * `kit-sun`'s water: the sea, the brook, and the brook as it is held from BROOK_HELD on. `real` has a water of its own, so none here. */
export type CoastParts = {
    dome: T.Mesh;
    sunDisc: T.Mesh;
    lamps: {
        value: number;
    };
    water: {
        sea: T.Mesh;
        brook: T.Mesh;
        held: T.Mesh;
    } | null;
};
export type Coast = {
    s: Set3;
    gap: T.Mesh;
    parts: CoastParts;
    at(t: number, time: number): void;
    envs(r: T.WebGLRenderer): void;
};
/** day: the day's table (coastDay, or realcoast.ts REAL_DAY). real: `?look=real` (its water and sky are realcoast.ts's). */
export declare function makeCoast(THREE: typeof T, pics: Pictures, day: readonly CoastLight[], real: boolean): Coast;
/** The letter on the swells: lift it to the sea's surface at its place, and tip it with the water. */
export declare function onSwell(p: T.Vector3, q: T.Quaternion, time: number, k: number, THREE: typeof T): void;
