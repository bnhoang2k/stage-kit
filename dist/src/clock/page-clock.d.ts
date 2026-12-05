/**
 * Longest step one frame may advance, seconds. src: motion-kit v0.5.0, knob `scroll.maxStep` (`dist/src/core/knob-values.js`, base 0.05;
 * `kinds/scroll/dials.json`, `maxStepMs: 50`). motion-kit's `realClockGap` gives each value a one-frame budget of 4 seek frames
 * (`BUDGET_MARGIN` in `dist/src/gate/self-checks.js`: "a 50 ms cap passes"), so a page on this clock passes it.
 */
export declare const MAX_DT = 0.05;
/** Fixed step for seeked or stepped playback, seconds. src: 60 Hz display frame, 1/60 s. */
export declare const STEP: number;
export type PageClock = {
    readonly t: number;
    /** Add one clamped step to `t` and return the step used. A hidden tab gives one step of MAX_DT, never a jump. */
    advance(realDt: number): number;
    /** Set `t` directly. Used when seeking. */
    set(t: number): void;
};
export declare function createPageClock(): PageClock;
