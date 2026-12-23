import type * as T from "three";
import type { HandoffDef, SceneInstance, StageContext, Target } from "../../../src/index.js";
import { Set3 } from "./set.js";
import { type Pictures } from "./surfaces.js";
import { type KitAssets } from "./kitlane.js";
import { type Kit } from "./room2.js";
import { type PropAssets } from "./props.js";
import { type KitCoastAssets } from "./kitcoast.js";
import { type Air, type Lens } from "./lens.js";
export declare const TAKE = 46;
type V = [number, number, number];
/** A smooth curve through the keys with a steady speed at each one (Hermite, finite-difference tangents). Exported for the props test (the
 * letter flies it until it lands on the roof). */
export declare function road(t: number): V;
/** Puts the camera and the letter where they are at time t. Every scene calls it, so they all agree. Exported for the houses' and street life's tests. */
export declare function pose(s: Set3, t: number): void;
/** `?look=real`: the letter's size as a share of the take's. In the take it is as wide as a third of a house, so the town reads as a model
 * set. It is life-size against each room (1) and shrinks once it is out of the window; it grows back on the way to the cottage door. */
export declare const REAL_K = 0.3;
export declare const realScale: (t: number) => number;
export type Models = {
    study: T.Group;
    window: T.Group;
    things: T.Group;
};
/** The dawn town's surfaces that wet themselves on the take's clock (surfaces.ts `rain`). */
export declare const RAIN_CLOCK: readonly ["SlateWet", "CobbleWet", "StoneWet", "Yard"];
export declare function makeRoomSide(ctx: StageContext, models: Models, pics: Pictures, town: FlightSide): SceneInstance;
/** `kitCoastCounts`: the kit coast's triangle and copy counts (kitcoast.ts makeKitCoast), when the look carries it. */
export type FlightSide = SceneInstance & {
    real?: boolean;
    /** `?look=real`: the take's one lens (lens.ts), the letter the night draws, and the night's air as it comes in at the window. */
    lens?: Lens;
    nightLetter?: T.Group;
    outside?(t: number): {
        air?: Air;
    };
    behind(target: Target, t: number): void;
    kitCoastCounts?: Readonly<Record<string, number>>;
};
/** look: a look test's name (?look=L1, L2, L3; look.ts), for the dawn town. Anything else, or none, draws the take as it is. */
export declare function makeFlightSide(ctx: StageContext, pics: Pictures, kit: Kit, props: PropAssets, look?: string | null, kitLane?: KitAssets, kitCoastAssets?: KitCoastAssets): FlightSide;
/** The window: wherever the room has nothing (its opening), the next place shows through, seen by the same camera. */
export declare const through: HandoffDef;
export {};
