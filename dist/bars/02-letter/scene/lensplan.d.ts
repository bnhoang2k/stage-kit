import type * as T from "three";
import type { GradeInput, LensAir, LensOptions, Shot, StageContext, Target } from "../../../src/index.js";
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
 * The colour of the light, for the places whose surfaces carry none (the coast, the doorstep): [t, exposure, contrast, saturation, split]. It goes to
 * the stage's grade (lookGrade).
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
/** A shot's own lens, over LENS (take.ts gives it, from the crew's list). */
export declare const shotLens: {
    of: ((t: number) => {
        aperture?: number;
        shutter?: number;
    }) | null;
};
export declare function lensAt(t: number): LensAt;
/**
 * The light level that `exposure` and the light's `contrast` together bring to 1. The stage takes its bloom before both, so this as its threshold
 * lets the same light bloom as if it were taken after them. That holds for grey light only: warm light glows a little less.
 * The contrast brightens by 1.5 at most (finish/light.ts).
 */
export declare function bloomThreshold(exposure: number, contrast: number): number;
/** The stage's grade at the take's time t: the desks' display values, and GRADE's light. Both sides of the take's one hand-off set it, so it is the
 * same whichever of them holds the view. It names every value each time, since a grade keeps what it was last given. */
export declare function lookGrade(t: number): GradeInput;
/** A fixed level for the lens, for tests and timing: every effect at full or at fewer samples whatever the frame rate, or all of them off. */
export type LensLevel = "full" | "light" | "off";
/** The page's `?lens=` switch. Only under `?stage-test`; without it the lens follows the stage (`s.slow`). */
export declare function lensLevel(q: URLSearchParams): LensLevel | undefined;
/** What the lens does at t (LENS), as `createLens` takes it. */
export declare function lensShot(t: number, slow: boolean, level?: LensLevel): Pick<Shot, "aperture" | "offset" | "shutter" | "contact" | "halation" | "edges" | "light">;
/** A fragment shader over a whole target, with the pictures `uA` and `uB`. */
export type Screen = {
    draw(out: Target): void;
    u: Record<string, {
        value: unknown;
    }>;
    dispose(): void;
};
export declare function screen(ctx: StageContext, frag: string, uniforms: Record<string, {
    value: unknown;
}>): Screen;
/** How the front place and the one behind it join into one picture. */
export type Join = {
    /** The front place alone; the other through its openings (`over`: the front is premultiplied, as the room is). */
    mode: "one" | "through" | "over";
    /** The camera the front was drawn with, and the one for the other place when its near and far differ. */
    camera: T.PerspectiveCamera;
    behind?: T.PerspectiveCamera;
    /** How bright the place seen through an opening is (an eye used to the dark sees daylight as white); with `one`, the front itself. */
    open?: number;
};
export type Joins = {
    /** The lens's join hook for this moment. It reads the layers "front" and, but for `one`, "behind". */
    hook(j: Join): NonNullable<Shot["join"]>;
    warm(out: Target): void;
    dispose(): void;
};
export declare function makeJoins(ctx: StageContext): Joins;
/** The street lamps' light in the air (night.ts lampMap), at the height of the lamps on flat ground. */
export type Lamps = {
    map: T.Texture;
    rect: T.Vector4;
    y: number;
    col: readonly [number, number, number];
};
/** A place's air: what the kit's lens takes, and the place's street lamps, when it has them. */
export type Air = LensAir & {
    lamps?: Lamps;
};
/** The lamps' glow in the mist, as the lens's `airGlow` hook. `set` says which lamps light this draw. */
export declare function lampGlow(THREE: typeof T): NonNullable<LensOptions["airGlow"]> & {
    set(lamps: Lamps | undefined): void;
};
/** What one draw of the take's lens needs. */
export type TakeShot = Omit<Join, "mode"> & {
    t: number;
    letter: T.Group;
    join: Join["mode"];
    air?: Air;
    /** The stage's `s.slow`. */
    slow: boolean;
};
/** The take's one lens: draw the places into `layer`, then `draw`. */
export type TakeLens = {
    /** Where a side draws its place ("front"), and the place behind its opening ("behind"). */
    layer(name: "front" | "behind", w: number, h: number): Target;
    /** False where the stage's targets hold no light above 1: the side then draws as `kit-sun` does, with no lens. */
    supported(target: Target): boolean;
    draw(out: Target, shot: TakeShot): void;
    /** Every program once, into a small target (before the take shows). */
    warm(): void;
    dispose(): void;
};
/** `at`: the camera and the letter at any time of the take (take.ts pose), for the shutter. */
export declare function makeTakeLens(ctx: StageContext, at: NonNullable<LensOptions["at"]>, end: number, level?: LensLevel): TakeLens;
