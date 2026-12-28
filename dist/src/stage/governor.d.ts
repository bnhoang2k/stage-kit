export declare const GOVERNOR: {
    /** Render scales, largest first. */
    readonly scales: readonly [1, 0.84, 0.7, 0.58, 0.5];
    /** The floor of the average rule when the page names none. */
    readonly minScale: 0.58;
    /** Weight of a new frame in the average: rt = rt * 0.94 + dt * 0.06. */
    readonly ema: 0.06;
    /** Step down when the average is above this, ms. */
    readonly down: 21;
    /** Step up only while the average is under this, ms. */
    readonly up: 18.5;
    /** Seconds of frames under `up` before a step up inside a move. */
    readonly upAfter: 5;
    /** Step-ups inside a move allowed from one level. */
    readonly maxRetries: 3;
    /** Milliseconds a level must have lasted before the average steps it down. */
    readonly downAfter: 1200;
    /** Milliseconds a level must have lasted before a step up inside a move. */
    readonly upElapsed: 6000;
    /** The average after any step, in milliseconds. */
    readonly resetAvg: 14;
    /** A frame longer than this many milliseconds is ignored: a wake from sleep or a hidden tab, not the move's own cost. */
    readonly ignoreOver: 200;
    /** A frame longer than this, ms, missed its beat (60 Hz is 16.7 ms; the slack absorbs timer jitter). */
    readonly slow: 20;
    /** Missed frames in a row that step the scale down one level (the missed-beat rule). */
    readonly slowRun: 2;
    /** Clean moves a first step up between moves waits for. */
    readonly upMoves: 1;
    /** The most clean moves a step up waits for: a step up that misses again doubles the wait, so a machine on the edge does not see slow frames at the start of every move. */
    readonly upMovesMax: 16;
};
export type Governor = {
    /**
     * Takes one frame: its length in ms, and whether a view moved in the frame before it. Returns the scale to draw this one at: 1 while nothing moves.
     * A move's first frame is not measured, since its length includes any sleep before it. A frame over 200 ms and one of no length change nothing. A
     * frame in a hand-off does not count toward the average: two scenes draw at once for a moment, which says nothing about the page after it.
     */
    frame(dtMs: number, moving: boolean, inHandoff?: boolean): number;
    /** The scale to draw at now. */
    readonly scale: number;
};
/**
 * minScale: the smallest scale the average rule may step down to (default 0.58). 1 turns the rule off.
 * moveScale: the smallest scale the missed-beat rule may step down to. Left out or 1: the rule is off.
 */
export declare function createGovernor(opts?: {
    minScale?: number;
    moveScale?: number;
}): Governor;
