import type * as T from "three";
import { type HouseAt } from "./houses.js";
import { type LifeArgs, type LifeKind } from "./lifekit.js";
import { type Box2 } from "./townplan.js";
type V = [number, number, number];
/** Town units to a metre: a 2 m door is 0.44 (houses.ts, a door 0.4 to 0.45). */
export declare const UPM = 0.22;
/** The ground a thing stands on: the setts, the pavement, the closes. */
export declare const GROUND: {
    readonly setts: -8.857;
    readonly pavement: -8.813;
    readonly close: -8.95;
};
/** Which part of the street a piece belongs to. */
export type Side = "setts" | "pavement" | "end" | "close" | "town";
export type LifeAt = {
    kind: LifeKind;
    args: LifeArgs;
    side: Side;
    /** Its foot (or, on a wall, its fixing), town units; its turn about y; a small lean; its size over life. */
    at: V;
    turn: number;
    tilt: number;
    s: number;
    /** Half its footprint in metres (x, z), for the dark under it; none for what hangs. */
    foot: readonly [number, number] | null;
};
/** A patch of light a lit window or lamp throws on the ground: its middle, half extents and strength. */
/** `wall`: it lies on an upright face instead, whose outside is turned this far about y (0: +z); hz is then its half height. */
export type SpillAt = {
    at: V;
    hx: number;
    hz: number;
    k: number;
    wall?: number;
};
/** A street lamp's light: its place and its strength (the night's field, life.ts). */
export type LampLight = {
    at: V;
    k: number;
};
export type LifePlan = {
    items: LifeAt[];
    spills: SpillAt[];
    lamps: LampLight[]; /** Every house's foot, turned as it stands. */
    feet: Box2[]; /** The chimney tops that smoke. */
    fires: V[];
};
export declare function lifePlan(THREE: typeof T, houses: readonly HouseAt[]): LifePlan;
export {};
