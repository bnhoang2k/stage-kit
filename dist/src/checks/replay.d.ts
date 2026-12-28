import type { CueSheet } from "../types.js";
import type { GateCtx, Place } from "./check.js";
/** The moments a replay looks at (page clock, ms): through each beat the sheet plays, counted from the page's start and from each input that may start it. */
export declare function replayMoments(sheet: CueSheet, inputs: readonly number[]): number[];
/**
 * Looks again at view `o`, which was empty in every picture so far, through all of its sheet: what flies through between two stops of the walk shows
 * here. Each moment is a seek, so it does not hang on how fast the page loads or draws. Ends with the first picture that holds something.
 */
export declare function replay(ctx: GateCtx, o: Place & {
    view: {
        id: string;
        sheet: unknown;
    };
}): Promise<void>;
