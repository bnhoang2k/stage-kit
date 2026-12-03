/** Longest step one frame may advance, seconds. src: the source site at 1cc8568, `Math.min(0.1, Math.max(0, now - last))`. */
export declare const MAX_DT = 0.1;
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
