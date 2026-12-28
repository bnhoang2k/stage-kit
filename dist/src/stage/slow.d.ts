export type SlowWatch = {
    /**
     * Takes one frame: its length in ms, and whether a view moved in the frame before it. True once `GOVERNOR.slowRun` frames in a row of one move
     * each missed their beat, until the move ends. A move's first frame is not measured, since its length includes any sleep before it. A frame over
     * `GOVERNOR.ignoreOver` and one of no length change nothing.
     */
    frame(dtMs: number, moving: boolean): boolean;
};
export declare function createSlowWatch(): SlowWatch;
