/** One timed run: the view it was timed for, and its ms on the graphics card. */
export type LensTime = {
    view: string;
    ms: number;
};
export type GpuTimer = {
    /** Turns the timing on or off. False when there is no timer of a graphics card; it then stays off. Off throws away the times nobody read. */
    on(on: boolean): boolean;
    /** Runs `run`, and while the timing is on, times what it draws on the graphics card, for view `view`. */
    timed(view: string, run: () => void): void;
    /**
     * The time of each run since the timing went on or since the last call, in the order they started. A run whose time cannot be trusted has none, so
     * the list can be shorter than the runs were.
     */
    times(): Promise<LensTime[]>;
    /** The WebGL context was lost: its queries went with it, and are never answered. */
    lost(): void;
};
/**
 * Times runs of drawing on the graphics card, one query each, for the test hooks `lensTiming` and `lensTimes`. Off (the start), `timed` only runs.
 *
 * WebGL runs one such query at a time. Runs that follow each other each get their own. A run inside another (a lens drawn by another lens's
 * join) gets none: the outer one's time holds it, under the outer one's view. A run that throws gives no time, since it did not draw all it should.
 *
 * A card may take the work in batches and time whole ones: on a Mac, scene drawing just before a run landed in the run's time. So the card is made to
 * finish all it has before the query (`settle`), which slows the page while the timing is on and changes no picture. It does so again after the
 * query, for a card that batches a run with what follows it: the Mac measured does not, once the wait before is there.
 *
 * `software`: WebGL draws on the processor. Chromium offers the same timer there, but its times say nothing of a graphics card, so it counts as none.
 */
export declare function createGpuTimer(gl: WebGL2RenderingContext, software: boolean, nextFrame?: () => Promise<unknown>): GpuTimer;
