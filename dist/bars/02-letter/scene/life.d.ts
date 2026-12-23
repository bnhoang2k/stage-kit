import type * as T from "three";
import { type LifeAt, type LifePlan } from "./lifeplan.js";
import type { HouseAt } from "./houses.js";
import type { Pictures } from "./surfaces.js";
export { lampField } from "./night.js";
export type Life = {
    group: T.Group;
    plan: LifePlan;
    update(time: number, camera: T.Camera): void;
};
/** Puts pieces of the plan into one geometry, in the town's units. */
export declare function buildLife(THREE: typeof T, items: readonly LifeAt[]): T.BufferGeometry;
export declare function makeLife(THREE: typeof T, houses: readonly HouseAt[], pics: Pictures, dawn: boolean): Life;
