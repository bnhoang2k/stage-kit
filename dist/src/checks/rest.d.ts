import type { Check } from "./check.js";
/** src: motion-kit v0.5.0 `loopStopsAtRest` (`dist/src/gate/kind-gate.js`): "0 rAF callbacks in the second after rest". */
export declare const REST_WINDOW_MS = 1000;
/**
 * What the check reads from the page: the stage's facts, not its own word (`asleep`). The page is at rest when every view's scene answered `same`
 * with its clock still (or the view is held or parked), every page player is still, no hand-off run is active, no page animation runs on the page
 * clock or on the document's own clock, nothing is pending, and the page has not scrolled for `SCROLL_SETTLE`.
 */
type Facts = {
    t: number;
    scrolledAt: number | null;
    pending: {
        count: number;
    };
    pageAnimations: number;
    handoffs: {
        active: boolean;
    }[];
    playersStill: boolean[];
    views: {
        id: string;
        mode: string;
        same: boolean;
        still: boolean;
        restSince: number | null;
    }[];
};
/** Why the page is not at rest now, or null when it is. Also used for the n/a line. */
export declare function notAtRest(s: Facts, documentAnimations: number): string | null;
/**
 * Fails a page whose stage keeps running frames or drawing once the page is at rest. The page loads (with `--log`, the log plays to its end), the
 * check waits up to 15 s for the stage's facts to say rest (`notAtRest`) on 3 reads in a row, then counts, over the next second, the rAF callbacks
 * the kit runs (through the gate's original `requestAnimationFrame`, which only the kit calls) and the WebGL draw calls. Any is a failure. A page
 * that never comes to rest (a scene that sways on its clock, a run that never ends) has nothing to test: `n/a`, with the first reason.
 */
export declare const check: Check;
export {};
