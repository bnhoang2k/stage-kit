import type { StageHooks } from "../stage/hooks.js";
import type { Diff, GateState } from "./check.js";
import type { PageHandle } from "./harness.js";
import type { Look } from "./pictures.js";
/** `window.__stage` as the checks read it: the hooks the stage installs, with `state()` typed as the part the gate reads. */
export type StagePage = Omit<StageHooks, "state"> & {
    state(): GateState;
};
/**
 * What a check sees on one browser frame. `fresh`: what the stage drew last belongs to the page as it stands now, so the two may be compared. It is
 * true when the stage drew a frame since the last look, and while it sleeps (nothing changed since its last frame). The page clock alone does not
 * say so: reading the state moves a sleeping stage's clock on with no frame drawn.
 */
export type FrameLook = {
    s: GateState;
    fresh: boolean;
};
/** A view's picture, as `__stage.target()` gives it. */
export type Picture = {
    w: number;
    h: number;
    data: Float32Array;
};
/** The helpers `drive` puts on the page (`window.__gate`). */
export type Driver = {
    /**
     * Looks at the stage on every browser frame, after the stage's own callback, through the page's original `requestAnimationFrame`, so no gate
     * wrapper counts it. The stage asks for its next frame inside this one, before the look does, so its callback stands first. A stage that slept
     * asks late, when an event wakes it: the look that finds it awake with no frame drawn asks again after this browser frame, so it stands behind the
     * stage again. Ends with the first answer of `look` that is not undefined, or with "stalled" when the
     * page clock has not moved for `limit` ms with no work pending: a clock the pending barrier holds (`Stage.pending`) is not a stalled stage.
     * `now`: the first look is at once, not on the next frame.
     */
    eachFrame<T>(limit: number, look: (f: FrameLook) => T | undefined, now?: boolean): Promise<T | "stalled">;
    /** What picture `t` (a `target()` read) holds. A value over what a half-float target can hold is stored as endless, so it counts as no number too. */
    look(t: Picture): Look;
    /**
     * The largest difference between two pictures and where it is. Endless where one of the two holds no number and the other does, and for two of
     * different sizes. Where both hold none there is nothing to compare: `look` finds those.
     */
    compare(a: Picture, b: Picture): Diff;
    /** Scrolls to `y` at once, whatever the page's `scroll-behavior` is. */
    scrollAt(y: number): void;
};
/** The page's window once `drive` ran. Used inside `page.evaluate`, where only the type crosses. */
export type GateWindow = {
    __stage: StagePage;
    __gate: Driver;
};
/**
 * Puts the driver on the page (once; a second call does nothing). Every check that watches live frames goes through it, so the rules for a stalled
 * stage, a held clock and a scroll are written once.
 */
export declare const drive: (h: PageHandle) => Promise<void>;
