import type * as T from "three";
import type { Pictures } from "./surfaces.js";
import { type WaterLight } from "./coded.js";
import type { HouseAt } from "./houses.js";
import { type PropAssets, type Props } from "./props.js";
export type Street = {
    group: T.Group;
    portal: T.Mesh;
    props: Props | null;
    update(time: number, camera: T.Camera): void;
};
/** The lane's end is the kit's (kitlane.ts), its wall and the culvert's mouth with it: the floor's slabs start at `nearZ` (the kit ground's near end)
 * in the kit's own setts, flags and kerb stone, and the pipe starts at `barrelBack` (the kit barrel's back). */
export type StreetKit = {
    nearZ: number;
    barrelBack: number;
    ground: {
        setts: T.Material;
        flags: T.Material;
        kerb: T.Material;
        uvs(g: T.BufferGeometry, at: readonly [number, number, number]): void;
    };
};
/** waterLight: the dawn's light on the water, and the coast's first light beyond the pipe's outlet (take.ts).
 * dress: the town's layout, which the lane's props are placed from (props.ts), and their loaded model (without it the lane is bare, as
 * the street's own tests build it).
 * real: the realistic look, whose boat folds more slowly (route.ts lateLetter). */
export declare function makeStreet(THREE: typeof T, pics: Pictures, waterLight: {
    town: WaterLight;
    outlet: WaterLight;
}, kit: StreetKit, dress?: {
    houses: readonly HouseAt[];
    assets: PropAssets;
}, real?: boolean): Street;
/** Drops every triangle of `g` (indexed) whose three corners all lie in front of z (greater): the kit barrel stands there. */
export declare function keepBehind(g: T.BufferGeometry, z: number): void;
