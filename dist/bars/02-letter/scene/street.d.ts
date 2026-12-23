import type * as T from "three";
import type { Pictures } from "./surfaces.js";
import { type WaterLight } from "./coded.js";
import type { HouseAt, LaneFoot } from "./houses.js";
import { type PropAssets, type PropPlan, type Props } from "./props.js";
export type Street = {
    group: T.Group;
    portal: T.Mesh;
    props: Props | null;
    update(time: number, camera: T.Camera): void;
};
/** The kit proof (?look=kit, kitlane.ts) stands in for the lane's end: the floor's slabs start at `nearZ` (the kit ground's near end),
 * the end wall and its coping are left out, and the pipe starts at `barrelBack` (the kit barrel's back). The water, its light and the
 * pipe's far opening stay. */
export type StreetKit = {
    nearZ: number;
    barrelBack: number;
    ground?: {
        setts: T.Material;
        flags: T.Material;
        kerb: T.Material;
        uvs(g: T.BufferGeometry, at: readonly [number, number, number]): void;
    };
};
/** waterLight: the dawn's light on the water, and the coast's midday beyond the pipe's outlet (take.ts). feet: the fronts
 * along each side (houses.ts laneFeet), which the lane's floor darkens toward. dress: the town's layout, which the lane's props are
 * placed from (props.ts), and their loaded model (without it the lane is bare, as the street's own tests build it). */
export declare function makeStreet(THREE: typeof T, pics: Pictures, waterLight: {
    town: WaterLight;
    outlet: WaterLight;
}, feet: {
    setts: readonly LaneFoot[];
    pavement: readonly LaneFoot[];
}, dress?: {
    houses: readonly HouseAt[];
    assets: PropAssets;
    plan?: (p: PropPlan) => PropPlan;
}, kit?: StreetKit): Street;
/** Drops every triangle of `g` (indexed) whose three corners all lie in front of z (greater): the kit barrel stands there. */
export declare function keepBehind(g: T.BufferGeometry, z: number): void;
