/**
 * Longest step one frame may advance, seconds: 50 ms, about three frames at 60 Hz. One slow frame then moves the scene by at most this much, and a
 * seeked page on this clock stays inside motion-kit's one-frame gap budget.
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
    /**
     * A film's video holds the time: while set, `t` is that time (read at once), and `advance` returns its clamped step but does not move
     * `t`, so live frames never move the clock. `follow(null)` lets go: `t` stays where it stands and `advance` moves it again.
     */
    follow(seconds: number | null): void;
    /** True while a `follow` holds the clock. */
    readonly following: boolean;
};
export declare function createPageClock(): PageClock;
