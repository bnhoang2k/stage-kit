import type { CueSheet } from "../types.js";
export declare const CATCH_UP = 3;
export declare const DRAIN = 2.4;
export declare const DEFAULT_HOLD = 3;
export type BeatClock = {
    /** Progress 0..1 of every beat. The array is live: read it, do not write it. */
    readonly p: readonly number[];
    /** Index of the current beat. */
    readonly beat: number;
    /** Direction of the last navigation: 1 forward, -1 back, 0 at rest or before any. */
    readonly dir: -1 | 0 | 1;
    /** True while the current beat is an `input` beat that has not been triggered. */
    readonly waiting: boolean;
    /**
     * True when a step of any length changes nothing: every beat sits where it settles (a scroll beat and a waiting input beat count as settled)
     * and no move on to the next beat is owed (a `time` beat, or a triggered `input` beat, in its hold is not still). Only navigation, `input()` or
     * `scroll()` moves a still clock. The stage sleeps only while every clock is still.
     */
    readonly still: boolean;
    step(dt: number): void;
    advance(): void;
    back(): void;
    go(beat: number): void;
    input(): void;
    scroll(progress: number): void;
    /** Eased value of one cue now. Spring cues may pass 1. Throws for an unknown id. */
    k(cueId: string): number;
    /** Seconds into the current beat. */
    at(): number;
    /** Reduced motion: every beat up to the current one sits at its end (p 1), every later beat at its start (p 0). A scroll beat keeps its own p. */
    settle(): void;
    reset(): void;
    /**
     * Puts the clock at beat `beat`, `frac` (0 to 1) of the way through it: every earlier beat complete, every later beat at its start, an input
     * beat among them triggered. Warm-up uses it to draw a beat part-way without playing the beats before it. Throws a RangeError for a beat the sheet
     * does not have.
     */
    place(beat: number, frac: number): void;
};
/** The length of every beat of `sheet`, seconds: its `dur`, or the end of its last cue. A spring cue lasts as long as its settling curve. */
export declare function beatDurations(sheet: CueSheet): number[];
export declare function createBeatClock(sheet: CueSheet): BeatClock;
