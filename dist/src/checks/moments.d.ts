import type { CueSheet } from "../types.js";
/** The points of a hand-off's progress a check looks at besides the beats: a long hand-off holds much of a page that the beats alone would miss. */
export declare const QUARTERS: readonly [0.25, 0.5, 0.75];
/** The quarter points of each hand-off that runs from the page's load, in page-clock milliseconds: its `dur` is in seconds, from 0. */
export declare const quartersOf: (handoffs: readonly {
    dur: number;
    active: boolean;
}[]) => number[];
/**
 * The moments (page-clock milliseconds) the seek checks go to: the midpoint and the end of every beat a sheet plays on its own. A `time` beat
 * starts when the one before it moves on (`delay + dur + hold` after that one began, hold 3 s unless the beat says: the clock's own rule in
 * `beat-clock.ts`). A `step` beat plays to its end and waits, so the sheet ends there. An `input` or `scroll` beat does not play by itself, so the
 * sheet ends before it. A beat the sheet marks as a clock (`clock: true` on a time or step beat: a time the page reads, or a schedule it counts
 * from input or idle, which it starts again at the end) does not settle,
 * so the sheet ends before it too: neither its midpoint nor its end is a moment. The result is sorted, with no repeats.
 */
export declare function momentsOf(sheets: readonly CueSheet[]): number[];
/**
 * One scrub plan for a view, in page-clock seconds: when to step into beat 1 and when to go back; `end` is when the drain is done and the two runs
 * are compared. A cut trip has no `end`: the view says when it has come to rest (`restSince`), and the check finds that moment (`REST_FRAMES`, `REST_CAP`).
 */
export type ScrubPlan = {
    step: number;
    back: number;
    end?: number;
    wait?: number;
};
/**
 * How many frames of unbroken `same` or `rest` answers a view must give after a cut back before the scrub compares it with a fresh run.
 * Three frames outlast one frame's lucky answer; the view's own word, not a time, decides the rest.
 */
export declare const REST_FRAMES = 3;
/**
 * The most a cut trip waits (seconds after the cut back) for the view to come to rest. It bounds the wait and is never a comparison time: a view
 * that has not rested by then fails, named. (src: the clock's `DEFAULT_HOLD` of 3 s is the time a landed beat is
 * held; a spring or a pass on `dt` that has not settled in three of those is a fault of the view, not a slow one).
 */
export declare const REST_CAP = 10;
/** How long a cut trip stays in the next beat: two frames, so the view takes the cut and draws it before it goes back. */
export declare const CUT_STAY: number;
/**
 * The trip from a step at `step` (page-clock seconds) into a next beat of length `dur1`, out of a beat with `room` seconds before it moves on by
 * itself (Infinity for a step beat), or null when it does not fit.
 * - A next beat with length: the run stays in it for `x`, half its length but at most a quarter of `room`, so the trip (forward `x`, drain
 *   `x / drain`) stays inside the room; the end is `2 * STEP` after the drain should finish.
 * - A next beat of length 0 (a cut): the clock lands it in one frame and drains it in one frame. The run stays `CUT_STAY` and goes back; there is
 *   no fixed end, the view's `restSince` says when to compare. The wait is `REST_CAP`, or less when `room` is shorter; null when that is less than `REST_FRAMES + 1` frames (the first frame after the cut back does not count, as `restTime` counts it).
 */
export declare function tripFrom(step: number, room: number, dur1: number, drain: number): ScrubPlan | null;
/** The failure line for a cut view that did not rest in time: it names the window, since the view may have rested too late rather than never. */
export declare function restFailure(id: string, wait: number): string;
/**
 * The page time (seconds) to compare a cut trip at, given the `restSince` the view reported: `REST_FRAMES` frames after the view rests, and never
 * before the cut back (a view that answers `rest` across the cut has a `restSince` from before it; the comparison counts from one frame after the
 * back). Null when that is later than `back + wait` or the view did not report one.
 */
export declare function restTime(back: number, restSince: number | null, wait?: number): number | null;
/**
 * When to step into beat 1 and back out again, so the path ends where a fresh run holds at the end of beat 0.
 * The step lands `2 * STEP` after beat 0 ends, so beat 0 is complete; the trip is `tripFrom`'s, with beat 0's hold as the room when beat 0 is
 * driven by time (a step beat waits, so its room has no end). Returns null when the sheet has no two beats to scrub between, or the trip does not fit.
 */
export declare function scrubPlan(sheet: CueSheet, drain: number): ScrubPlan | null;
/** The end of every beat a sheet plays on its own, as `{ id, ms }` (page-clock milliseconds), by the same rules as `momentsOf`. */
export declare function beatEnds(sheet: CueSheet): {
    id: string;
    ms: number;
}[];
/** The most moments `logMoments` returns. At about 25 s a moment (two fresh pages each), 4 keeps seek-twice under the 150 s bound. */
export declare const MAX_LOG_MOMENTS = 4;
/** The midpoint (milliseconds) of each gap between the times of the viewer's inputs in `log` (not a scroll, not a stall), before any thinning. */
export declare function gapsOf(log: readonly {
    t: number;
    kind?: string;
}[]): number[];
/**
 * The moments (log-clock milliseconds) the seek checks go to with `--log`: the midpoint of each gap between the times of the viewer's inputs that
 * are not scrolls or stalls (a "gap" event measures a frame, not a viewer: every gap between inputs, so each logged step sits between two comparisons), and the last event plus `settleMs` plus `2 * STEP` (the page
 * after its last input has played out). Events at one time make no gap. When more than `MAX_LOG_MOMENTS` would result, the last one stays and the
 * gaps are thinned evenly.
 */
export declare function logMoments(log: readonly {
    t: number;
    kind?: string;
}[], settleMs: number): number[];
