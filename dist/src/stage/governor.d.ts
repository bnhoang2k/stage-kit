export declare const GOVERNOR: {
    /** Weight of a new frame in the average: rt = rt * 0.94 + dt * 0.06. src: the deck study. */
    readonly ema: 0.06;
    /** Step down when the average is above this, ms. src: the deck study, "rt > 21 ms". */
    readonly down: 21;
    /** Step up only while the average is under this, ms. src: the deck study, "under 18.5 ms". */
    readonly up: 18.5;
    /** Seconds of frames under `up` before a step up. src: the deck study, "5 s of frames under 18.5 ms". */
    readonly upAfter: 5;
    /** Render scales, largest first. src: the deck study, "J=[1,.84,.7,.58]". */
    readonly scales: readonly [1, 0.84, 0.7, 0.58];
    /** Step-ups allowed from one level. src: the deck study, "limited to 3 retries per level". */
    readonly maxRetries: 3;
    /** Milliseconds a level must have lasted before a step down. src: the deck study, "after 1200 ms". */
    readonly downAfter: 1200;
    /** Milliseconds a level must have lasted before a step up. src: the deck study, "with 6 s elapsed". */
    readonly upElapsed: 6000;
    /** The average after any step, in milliseconds. src: the deck study, "resets the average to 14". */
    readonly resetAvg: 14;
    /** A frame longer than this many milliseconds is ignored. src: the deck study, "ignores ... frames over 200 ms". */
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
export declare function createGovernor(): Governor;
