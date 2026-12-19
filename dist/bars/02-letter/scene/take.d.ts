import type * as T from "three";
import type { HandoffDef, SceneInstance, StageContext, Target } from "../../../src/index.js";
import { type Pictures } from "./surfaces.js";
import { type KitAssets } from "./kitlane.js";
import { type Kit } from "./room2.js";
import { type PropAssets } from "./props.js";
import { type KitCoastAssets } from "./kitcoast.js";
export declare const TAKE = 46;
type V = [number, number, number];
/** A smooth curve through the keys with a steady speed at each one (Hermite, finite-difference tangents). Exported for the props test (the
 * letter flies it until it lands on the roof). */
export declare function road(t: number): V;
export type Models = {
    study: T.Group;
    window: T.Group;
    things: T.Group;
};
/** The dawn town's surfaces that wet themselves on the take's clock (surfaces.ts `rain`). */
export declare const RAIN_CLOCK: readonly ["SlateWet", "CobbleWet", "StoneWet", "Yard"];
export declare function makeRoomSide(ctx: StageContext, models: Models, pics: Pictures, town: FlightSide): SceneInstance;
/**
 * One warm-up that draws whole places in a frame: `load` (all of them, at creation), `off` (all of them, at the first draw after the film went off) or
 * `later` (the later places, once their non-blocking build is ready); the take's time, the film's state, and whether the film had shown live before it.
 */
export type WholeWarm = {
    kind: "load" | "off" | "later";
    t: number;
    film: string;
    lived: boolean;
};
/**
 * `kitCoastCounts`: the kit coast's triangle and copy counts (kitcoast.ts makeKitCoast), when the look carries it. `warms` and `built`: the whole
 * warm-ups that ran and where the later places' build stands, for the page's film tests (page.ts `?film-probe`).
 */
export type FlightSide = SceneInstance & {
    behind(target: Target, t: number): void;
    kitCoastCounts?: Readonly<Record<string, number>>;
    warms: readonly WholeWarm[];
    built(): string;
};
/**
 * look: a look test's name (?look=L1, L2, L3; look.ts), for the dawn town. Anything else, or none, draws the take as it is.
 * filmOn: the page plays this take's film first (film.ts `filmOn`), so the stage warms the scene and the scene does not block on it here.
 * `"measure"` is the recorder's warm pass: as `true`, but the scene also keeps its own later build off, so a cold run shows every program.
 * film: the film's state now (`FilmHandle.state`), read with `filmOn` true. A film that goes off before the take's first live draw gets today's
 * blocking warm-up at that draw; while the film is on, or once live has drawn, no whole place is drawn in a frame.
 */
export declare function makeFlightSide(ctx: StageContext, pics: Pictures, kit: Kit, props: PropAssets, look?: string | null, kitLane?: KitAssets, kitCoastAssets?: KitCoastAssets, filmOn?: boolean | "measure", film?: () => string): FlightSide;
/** The window: wherever the room has nothing (its opening), the next place shows through, seen by the same camera. */
export declare const through: HandoffDef;
export {};
