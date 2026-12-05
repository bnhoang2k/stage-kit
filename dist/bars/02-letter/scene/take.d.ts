import type * as T from "three";
import type { HandoffDef, SceneInstance, StageContext, Target } from "../../../src/index.js";
import type { Pictures } from "./surfaces.js";
import { type Kit } from "./room2.js";
export declare const TAKE = 46;
export type Models = {
    study: T.Group;
    window: T.Group;
    things: T.Group;
};
export declare function makeRoomSide(ctx: StageContext, models: Models, pics: Pictures, town: FlightSide): SceneInstance;
export type FlightSide = SceneInstance & {
    behind(target: Target, t: number): void;
};
export declare function makeFlightSide(ctx: StageContext, pics: Pictures, kit: Kit): FlightSide;
/** The window: wherever the room has nothing (its opening), the next place shows through, seen by the same camera. */
export declare const through: HandoffDef;
