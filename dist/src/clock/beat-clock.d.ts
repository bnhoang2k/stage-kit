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
    /** Moves on to the first beat that follows the current one (`nextBeat`). Does nothing when none does. */
    advance(): void;
    /** Goes to the beat the current one hangs off (`beatParents`). Does nothing on the first beat. */
    back(): void;
    /** Cuts to any beat: the beats on the way to it catch up, every other beat drains. */
    go(beat: number): void;
    input(): void;
    scroll(progress: number): void;
    /** Eased value of one cue now. Spring cues may pass 1. Throws for an unknown id. */
    k(cueId: string): number;
    /** Seconds into the current beat. */
    at(): number;
    /** Reduced motion: every beat on the way to the current one, and the current one, sits at its end (p 1), every other beat at its start (p 0). A scroll beat keeps its own p. */
    settle(): void;
    reset(): void;
    /**
     * Puts the clock at beat `beat`, `frac` (0 to 1) of the way through it: every beat on the way to it complete, every other beat at its start, an input
     * beat among them triggered. Warm-up uses it to draw a beat part-way without playing the beats before it. Throws a RangeError for a beat the sheet
     * does not have.
     */
    place(beat: number, frac: number): void;
};
/**
 * The beat each beat of `sheet` hangs off, as an index: the beat its `after` names, or the beat before it; -1 for the first beat. A sheet with no
 * `after` is a line. With one, it is a tree: the beats that lead to the current beat play, every other beat drains. Throws a RangeError for an
 * `after` that names no earlier beat (a beat hangs off a beat written before it, so the order of the sheet is still an order to play it in), and
 * for a beat with no `after` written right after a beat that has one.
 */
export declare function beatParents(sheet: {
    beats: readonly {
        id: string;
        after?: string;
    }[];
}): number[];
/** True when beat `i` is `beat` or leads to it: `i` sits on the way from the first beat to `beat`. `parents` is `beatParents(sheet)`. */
export declare function onBeatPath(parents: readonly number[], beat: number, i: number): boolean;
/** The first beat that hangs off `beat`, in the sheet's order: where `advance()` and a time beat's own move on go. -1 when none does. */
export declare function nextBeat(parents: readonly number[], beat: number): number;
/** The beats a sheet plays through by itself, in order: the first beat, then the first beat that follows each (`nextBeat`). A side beat is not among them. */
export declare function mainLine(parents: readonly number[]): number[];
/** The length of every beat of `sheet`, seconds: its `dur`, or the end of its last cue. A spring cue lasts as long as its settling curve. */
export declare function beatDurations(sheet: CueSheet): number[];
export declare function createBeatClock(sheet: CueSheet): BeatClock;
