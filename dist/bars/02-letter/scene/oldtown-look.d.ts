import type * as T from "three";
import { type Pictures } from "./surfaces.js";
/** How brightly the dawn town's windows are lit: 0, but in the storm (take.ts). */
export declare const DAWN_LIT: {
    value: number;
};
export type TownSkin = {
    ground: T.MeshStandardMaterial;
    fabric: T.MeshStandardMaterial;
    roof: T.MeshStandardMaterial;
    pane: T.MeshStandardMaterial;
};
/** The three surfaces for one hour of the town. The lit rooms are the night's; at dawn everyone is still asleep, or up without a lamp. */
export declare function townSkin(THREE: typeof T, pics: Pictures, dawn: boolean, map: Uint8Array<ArrayBuffer>): TownSkin;
