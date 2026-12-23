import type * as T from "three";
import type { StageContext, Target } from "../../../src/index.js";
/**
 * The lens over the take: [t, aperture, focus, shutter, contact].
 * `aperture`: the blur disc's radius for a point infinitely far, as a share of the frame's height (0: everything sharp).
 * `focus`: the focus distance as a share of the distance to the letter (1: on the letter; more: behind it).
 * `shutter`: how long it is open, seconds. A quarter turn of film's or less (1/96): at a half turn the culvert's bricks and the brook's banks
 * were streaks.
 * `contact`: the contact darkening's reach, in units (a metre is 0.21 in the town, 2.3 in the rooms and on the coast).
 */
export declare const LENS: number[][];
/**
 * The lens's own grade, for the places whose surfaces carry none (the coast, the doorstep): [t, exposure, contrast, saturation, split].
 * `split`: how far the shade goes to blue and the light to amber. The rooms and the towns stand at no change: 1, 1, 1, 0.
 */
export declare const GRADE: number[][];
/** The grade at t: straight from key to key, eased, so it never overshoots and is exactly nothing outside its keys. */
export declare function gradeAt(t: number): [number, number, number, number];
export type LensAt = {
    aperture: number;
    focus: number;
    shutter: number;
    contact: number;
};
export declare function lensAt(t: number): LensAt;
/** The light that shafts through a place's air: its shadow map, and how thick the air is. */
export type Air = {
    light: T.DirectionalLight;
    /** The scattered light's colour and strength, per unit of air. */
    col: readonly [number, number, number];
    /** How much of it is low down: the ground's height, and how fast it thins with height (units). */
    ground: number;
    fall: number;
    /** How far along the ray it is gathered, units. */
    far: number;
    /** How strongly it scatters forward (0 even, toward 1 only near the light). */
    g: number;
    /** The street lamps' light in the air (night.ts lampMap), when the place has them. */
    lamps?: {
        map: T.Texture;
        rect: T.Vector4;
        y: number;
        col: readonly [number, number, number];
    };
};
/** What one draw of the lens needs. */
export type Shot = {
    t: number;
    camera: T.PerspectiveCamera;
    letter: T.Group;
    /** How `a` and `b` join: `a` alone; `b` through `a`'s openings (`over`: `a` is premultiplied, as the room is); or night and dawn either side of a line. */
    join: "one" | "through" | "over" | "wipe";
    /** The camera's near and far for `b`, when they differ. */
    behind?: T.PerspectiveCamera;
    line?: T.Vector4;
    /** `wipe`: how far the dawn has come over the sheet, 0 (all night) to 1 (all dawn), so its first and last frames meet the shots beside them. */
    meet?: number;
    /** How bright `b` is shown (an eye used to the dark sees daylight through an opening as white). */
    open?: number;
    air?: Air;
    /** How much of the contact darkening is used (0 to 1). */
    contactK?: number;
};
export type Lens = {
    /** Where a side draws its place, and the place behind its opening. Colour with depth, `w` by `h`. */
    a(w: number, h: number): Target;
    b(w: number, h: number): Target;
    /** True when the stage's targets hold light above 1 (without them the side draws as it did, with no lens). */
    fits(target: Target): boolean;
    draw(out: Target, shot: Shot): void;
    /** Every program once, into small targets (before the take shows). */
    warm(): void;
};
/** `at`: the camera and the letter at any time of the take (take.ts pose), for the shutter. */
export declare function makeLens(ctx: StageContext, at: (t: number) => {
    camera: T.PerspectiveCamera;
    letter: T.Group;
}, end: number): Lens;
