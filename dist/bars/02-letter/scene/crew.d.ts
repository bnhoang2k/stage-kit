import type { CameraShot, Framing, Vec3 } from "../../../src/index.js";
/** What a shot may start from: the one-move camera at `t` (the ride through the window, the culvert and the door keeps its road). */
export type Road = {
    base: Framing;
};
export type CrewShot = CameraShot<Road> & {
    /** Its lens: the blur disc and the shutter, instead of lensplan.ts LENS. */
    aperture?: number;
    shutter?: number;
};
/** The cut from night to dawn: the plane crosses the moon, and the next camera sees it by day. */
export declare const DAYBREAK = 8.6;
/**
 * The shot list. `letter`: where the letter is at `t` (take.ts letterAt). `size`: its size as a share of the desk's (take.ts realScale).
 */
export declare function makeCrew(letter: (t: number) => Vec3, size: (t: number) => number): import("../../../src/index.js").Shots<CrewShot>;
export type Crew = ReturnType<typeof makeCrew>;
/** The letter after the roof, without its bob: what the crew follows (take.ts letterAt joins it to the flight's road). */
export declare const latePlace: (t: number) => Vec3;
