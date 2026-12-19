export declare const MOVE_GOVERNOR: {
    /** A frame longer than this, ms, missed its beat (60 Hz is 16.7 ms; the slack absorbs timer jitter). */
    readonly slow: 20;
    /** Missed frames in a row that step the scale down one level. */
    readonly slowRun: 2;
    /** Render scales, largest first. */
    readonly scales: readonly [1, 0.84, 0.7, 0.58, 0.5];
    /** A frame longer than this, ms, is ignored: a wake from sleep or a hidden tab, not the move's own cost. */
    readonly ignoreOver: 250;
    /** Clean moves a first step up waits for. */
    readonly upAfter: 1;
    /** The most clean moves a step up waits for. */
    readonly upAfterMax: 16;
};
export type MoveGovernor = {
    /** A move starts. Steps up one level when enough moves before it ran with no missed frame. Returns the scale for the move. */
    begin(): number;
    /** Takes one move frame's length in ms and returns the scale to use from the next frame. */
    sample(dtMs: number): number;
    /** The move ended. */
    end(): void;
    /** The scale a move draws at now. */
    readonly scale: number;
};
/**
 * minScale: the smallest scale a move may draw at. The scales under it are left out. It must be in (0, 1]; 1 turns the
 * governor off (every move draws at full size).
 */
export declare function createMoveGovernor({ minScale }: {
    minScale: number;
}): MoveGovernor;
