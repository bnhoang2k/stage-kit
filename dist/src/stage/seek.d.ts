import type { BeatClock } from "../clock/beat-clock.js";
import type { InputEvent } from "./input-log.js";
/** What a seek needs from the stage. The stage supplies it; this file touches no stage state itself. */
export type SeekHost = {
    /** Halts the live loop, puts every clock (page, beat, player, hand-off run) back at its start, and clears the input log. */
    reset(): void;
    /** Feeds one logged event to its owner, as the live path did. */
    deliver(e: InputEvent): void;
    /** One frame of `dt` seconds. Only the last step of a seek has `draw` true. */
    step(dt: number, draw: boolean): void;
    /**
     * Null when no registered async work is pending (`Stage.pending`). Otherwise a promise that settles once it all has: true to go on, false
     * when this seek is no longer the stage's latest (a later seek started meanwhile), which ends it. Left out: a seek never holds.
     */
    held?(): PromiseLike<boolean> | null;
};
/**
 * Replays the page from 0 to `ms` in whole 1/60 s steps and one shorter step for the remainder (motion-kit's fixed-clock
 * contract). Each logged event is fed before the first step that starts at or after its time, which is when the live
 * loop saw it. An event later than the start of the last step is dropped, as the live frame ending there had not seen it.
 * Nothing draws until the last step. The result is a pure function of `ms` and `log` when every scene either keeps no state outside
 * the clocks or implements `SceneInstance.reset`, which the host calls in `reset()`. A scene with live state and no `reset` is pure
 * only on a fresh page.
 *
 * The pending barrier: before each step, both before and after that moment's events are fed, the replay asks `host.held()`. While async
 * work is pending, the page clock holds at that moment until the work settles, so work a logged input starts (an engine load, an async
 * `create`) lands at the same page-clock moment in every seek, however long it takes on the wall clock. With nothing pending the whole
 * seek runs in one task and returns undefined; once it holds, it returns a promise that settles when the seek has drawn (or was overtaken).
 *
 * `from` (a step stepping, `gridSteps`): the page already stands after `from` whole steps of this same plan, so the replay skips the reset
 * and the events fed before step `from`, and runs the steps from `from` on. The result is the one a replay from 0 gives, step for step.
 * It throws a RangeError when the plan has fewer than `from` steps (a time behind the page).
 */
export declare function seek(host: SeekHost, ms: number, log?: readonly InputEvent[], from?: number): void | Promise<void>;
/**
 * How many steps a seek to `ms` runs when they are all whole 1/60 s steps, or null when the last one is shorter (a seek to 0 runs one step with no
 * time in it). The page stands on the same picture after those steps whether a seek or a stepping run them, so a later step may go on from there.
 */
export declare function gridSteps(ms: number): number | null;
/** A logged event a seek feeds, and the step it is fed before. */
type Fed = {
    e: InputEvent;
    step: number;
};
/** A seek's steps and the events it feeds: the one rule `seek` replays by, and what `seekEndScroll` reads. */
export type SeekPlan = {
    /** How many steps the seek runs (at least 1: a seek to 0 draws once). */
    count: number;
    /** The length of step `i`, seconds. */
    dt(i: number): number;
    /** The events fed, in feeding order, each with the step it is fed before. An event later than the start of the last step is not here. */
    fed: readonly Fed[];
};
/**
 * The steps of a seek to `ms` and the events of `log` it feeds: whole 1/60 s steps and one shorter step for the remainder; each event fed before
 * the first step that starts at or after its time; an event later than the start of the last step dropped. Throws a RangeError for a time before 0.
 */
export declare function seekPlan(ms: number, log: readonly InputEvent[]): SeekPlan;
/**
 * The page-clock time (seconds) of the step a seek feeds an event logged at `t` before: the first step start at or after `t`, by `seekPlan`'s
 * rule and its sum of steps. Live play's frames fall anywhere; page code that starts its own time from a logged input (a film clock)
 * counts that time from here in live play too, so both runs start it at the same page time.
 */
export declare function fedAt(t: number): number;
/** The scroll position a seek to `ms` with `log` leaves the window at: the last scroll event it feeds (`seekPlan`), or 0 (a seek starts at the top). */
export declare function seekEndScroll(ms: number, log: readonly InputEvent[]): number;
/**
 * Puts a beat clock at beat `beat`, `t` seconds in: every beat on the way to it built (p 1), every other beat at its start.
 * The clock has no setter, so this drives it: it fills the beats on the way to `beat`, drains `beat` back to 0 the way a back
 * navigation does, enters it going forward, then steps `t` in whole 1/60 s steps and one shorter one.
 * Throws a RangeError for a beat the sheet does not have.
 */
export declare function placeBeat(clock: BeatClock, beat: number, t: number): void;
export {};
