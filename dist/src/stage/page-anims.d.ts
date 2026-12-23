/**
 * The page's own CSS transitions and animations under the elements the stage binds, run on the page clock (the stage clocks them:
 * a seek once drew a section blank because its fade had started at the seek, at 0). The stage adopts an animation the step it first appears: paused, stamped with that step's page time, and from then set to the page
 * time since. Live frames and a seek's replay steps both call `run` in frame step 2, so live play to a time and a seek to it agree.
 */
/**
 * What a caller that clocks more than the bound elements (a page time that clocks the whole document) passes: `skip` says an animation is
 * another clock's (a page player's root, an element the stage binds), so it is never adopted, and one adopted before its owner came is handed
 * back to the document timeline from where it stands; `from` is the page time (s) a new animation is stamped at (the step's start on a seek's
 * grid, so live frames and a seek's steps stamp it alike). Only an animation first seen in this run whose current time is at most `fresh` ms
 * (the document's clock moved it by part of a frame since it began; default: any) is stamped there; one already running when the caller first
 * sees it (before its first step, after a lost context, handed over by an owner that went) or seen in an earlier run is adopted where it stands,
 * never restarted. `since(stamp, t)` is the caller's clock: the ms it counts from page time `stamp` to `t` (default `(t - stamp) * 1000`; a
 * page time may add the stalls it carried). Without them: every animation under `roots`, adopted where it stands.
 */
export type PageAnimationsOptions = {
    skip?: (a: Animation) => boolean;
    from?: number;
    fresh?: number;
    since?: (stamp: number, t: number) => number;
};
export type PageAnimations = {
    /** Frame step 2, after the bindings wrote: adopts every new CSS transition and animation under `roots` and sets every adopted one to `t` (page seconds). */
    run(roots: readonly Element[], t: number, opts?: PageAnimationsOptions): void;
    /**
     * A seek's reset, after the page's flags and values are back at their first values. Cancels every CSS transition under `roots` (the page at
     * time 0 has none in flight; the reset's own style change makes some), so the replay makes them again. A CSS animation that stays (one the
     * page shows from its first frame) is set back to its start, stamped at 0. Forgets every other stamp. A script animation is never touched.
     */
    reset(roots: readonly Element[], opts?: Pick<PageAnimationsOptions, "skip">): void;
    /**
     * The stage stops stepping (context loss, dispose): hands every adopted animation back to the document timeline from where it stands
     * (`play()`), and forgets the stamps. Without it the page's CSS would stay frozen at its last stepped value. The next `run` adopts what is
     * still running, again from where it stands.
     */
    release(): void;
    /** How many adopted animations are live now. */
    count(): number;
};
export declare function createPageAnimations(): PageAnimations;
