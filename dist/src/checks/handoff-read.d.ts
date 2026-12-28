import type { Diff, GateCtx } from "./check.js";
/** What one hand-off's stills showed, for the checks asked. A still that threw is `threw`, for the check it was drawn for to report. */
type HandoffRead = {
    id: string;
    /** The view that shows it. */
    at: string;
    /** Why it was not read: its view was not drawn, or a later hand-off had taken its place when its page was opened again. */
    missed?: string;
    /** At p = 0 and 1, the hand-off's own render against the side alone. */
    ends: {
        p: 0 | 1;
        side: "A" | "B";
        d: Diff;
    }[] | {
        threw: unknown;
    };
    /** The forward pictures at 0.3 and 0.7 against each other, then each reversed at `p` against forward at 1 - p. */
    mirror: {
        apart: Diff;
        pairs: {
            p: number;
            d: Diff;
        }[];
    } | {
        threw: unknown;
    };
};
/** Why a check of hand-offs had nothing to test. */
export declare const NO_HANDOFF = "no hand-off exists at load or on the walk";
/**
 * What `endpoint-identity` and `reverse-mirror` judge, read once for the two: every hand-off of a wanted view (`GateCtx.listed`: at load, on the walk,
 * or made by an input of the log), each on one page of its own, with its view in the window.
 */
export declare const handoffReads: (ctx: GateCtx) => Promise<HandoffRead[]>;
export {};
