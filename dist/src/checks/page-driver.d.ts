import type { StageHooks } from "../stage/hooks.js";
import type { GateState } from "./check.js";
import type { PageHandle } from "./harness.js";
/** `window.__stage` as the checks read it: the hooks the stage installs, with `state()` typed as the part the gate reads. */
export type StagePage = Omit<StageHooks, "state"> & {
    state(): GateState;
};
/** What a check sees on one browser frame: `fresh` when the page clock moved since the last look, so the stage drew a frame. */
export type FrameLook = {
    s: GateState;
    fresh: boolean;
};
/** The helpers `drive` puts on the page (`window.__gate`). */
export type Driver = {
    /**
     * Looks at the stage on every browser frame, after the stage's own callback (it registered first), through the page's original
     * `requestAnimationFrame`, so no gate wrapper counts it. Ends with the first answer of `look` that is not undefined, or with "stalled" when the
     * page clock has not moved for `limit` ms with no work pending: a clock the pending barrier holds (`Stage.pending`) is not a stalled stage.
     * `now`: the first look is at once, not on the next frame.
     */
    eachFrame<T>(limit: number, look: (f: FrameLook) => T | undefined, now?: boolean): Promise<T | "stalled">;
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
