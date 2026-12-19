export declare const GOVERNOR: {
    /** Weight of a new frame in the average: rt = rt * 0.94 + dt * 0.06. */
    readonly ema: 0.06;
    /** Step down when the average is above this, ms. */
    readonly down: 21;
    /** Step up only while the average is under this, ms. */
    readonly up: 18.5;
    /** Seconds of frames under `up` before a step up. */
    readonly upAfter: 5;
    /** Render scales, largest first. */
    readonly scales: readonly [1, 0.84, 0.7, 0.58];
    /** Step-ups allowed from one level. */
    readonly maxRetries: 3;
    /** Milliseconds a level must have lasted before a step down. */
    readonly downAfter: 1200;
    /** Milliseconds a level must have lasted before a step up. */
    readonly upElapsed: 6000;
    /** The average after any step, in milliseconds. */
    readonly resetAvg: 14;
    /** A frame longer than this many milliseconds is ignored. */
    readonly ignoreOver: 200;
};
export type Governor = {
    /**
     * Takes one frame's length in ms and returns the scale to use now. A frame in a hand-off, a frame over 200 ms and a frame of no length
     * change nothing: they add nothing to the average, to the elapsed time or to the calm run. (The stage never calls it for a hidden tab.)
     */
    sample(dtMs: number, inHandoff: boolean): number;
    readonly scale: number;
};
/**
 * minScale: the smallest render scale the governor may step down to. The scales under it are left out, so a page that would
 * rather run slower than look soft stops at, say, 0.84. Default: every scale (down to 0.58). It must be in (0, 1].
 */
export declare function createGovernor({ minScale }?: {
    minScale?: number;
}): Governor;
