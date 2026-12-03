import type { Check, GateCtx } from "./check.js";
type Entry = {
    id: string;
    first: number;
    steady: number;
    built: number;
    gaps: number[];
};
/**
 * Walks one page with the live scheduler on (`?live-sched`): every view that is outside the window at scroll 0 is scrolled to within one screen
 * (its top 1.5 windows down, as `warm.test.ts` does), given until its warm-up reports done (or the gate's 15 s bound), then 40 quiet frames, then scrolled into the window.
 * Frame times are the gaps between the browser's own frame callbacks. Returns, per view, the longest gap around its first drawn frame and the median of
 * the gaps before. Null for `first` and `steady` is not used: a view that never draws is an error.
 */
export declare function walk(ctx: GateCtx): Promise<{
    entries: Entry[];
    seen: number;
    warnings: string[];
}>;
/**
 * Passes when the first frame after a view enters the window is under 3 times the median frame and no new program was built as it came in (two separate failure lines). The page runs with the live scheduler on, so the
 * stage warms a view before it comes in (the spec's fault is a scene that builds a material only when it first draws live). A view in the first
 * window at load never enters, so with no view outside it the check is `n/a`.
 */
export declare const check: Check;
export {};
