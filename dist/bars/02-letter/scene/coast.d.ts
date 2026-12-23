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
/** The day's table with its first moment (the coast as the boat comes out of the culvert) changed: a look's own morning (look.ts
 * `coast`). Left out: the take's midday. */
export declare const coastDay: (first?: Partial<CoastLight>) => readonly CoastLight[];
/** The coast's light on its water at day d (coded.ts WaterLight): the dome's colours, the sun, the sky's light (the hemisphere's sky
 * times its intensity, and the environment's horizon times its intensity), all over pi as three.js's diffuse takes them. */
export declare function waterLight(THREE: typeof T, d: number, envI: number, out: WaterLight, day?: readonly CoastLight[]): WaterLight;
export declare function newWaterLight(THREE: typeof T): WaterLight;
/** The ground's height: banks either side of the stream, a beach that runs down under the sea. */
export declare function ground(x: number, z: number): number;
/** From here the camera has passed the brook's mouth and looks back at it only from the sea: the brook is its own held water again. */
export declare const BROOK_HELD = 31.8;
/** The code coast's own parts, for the kit coast (kitcoast.ts) to stand in for: the ground, the bank's stone face and the box on it,
 * the trees, everything of the cottage and its quay (not its porch lamp or the gap under the door), and the panes' glass (its glow is
 * the day's evening light in the windows). And, for the kit coast's light under its look: the sea, the sky's dome and the sun's disc,
 * the brook's water and its held water (held from BROOK_HELD on). */
export type CoastParts = {
    ground: T.Mesh;
    bankFace: T.Mesh;
    bankTop: T.Mesh;
    trees: T.InstancedMesh;
    house: T.Object3D[];
    glass: T.MeshStandardMaterial;
    sea: T.Mesh;
    dome: T.Mesh;
    sunDisc: T.Mesh;
    brook: T.Mesh;
    held: T.Mesh;
};
export type Coast = {
    s: Set3;
    gap: T.Mesh;
    parts: CoastParts;
    at(t: number, time: number): void;
    envs(r: T.WebGLRenderer): void;
};
/** day: the day's table (coastDay); left out, the take's own. real: `?look=real` (its water and sky are realcoast.ts's). */
export declare function makeCoast(THREE: typeof T, pics: Pictures, day?: readonly CoastLight[], real?: boolean): Coast;
/** The letter on the swells: lift it to the sea's surface at its place, and tip it with the water. */
export declare function onSwell(p: T.Vector3, q: T.Quaternion, time: number, k: number, THREE: typeof T): void;
