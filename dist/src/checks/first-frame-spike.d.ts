import type { Check } from "./check.js";
/**
 * The steady frame after an entry: the median of the gaps that follow the three around the first frame (`at - 2` to `at`), counting only gaps in
 * which the stage ran a frame (`drew[k]`), at most `MEDIAN_FRAMES` of them. The entry's own gaps are left out, so the spike never raises its own
 * baseline; the gaps the stage slept through are left out, so a page at rest is compared with its own drawing, not with a bare browser frame.
 */
export declare function steadyAfter(iv: readonly number[], drew: readonly boolean[], at: number): {
    steady: number | null;
    drawn: number;
};
/**
 * Passes when the first frame after a view enters the window is under 3 times the steady frame (the median of the frames the stage drew after the
 * entry, `steadyAfter`) and no new program was built as it came in (two separate failure lines). The page runs with the live scheduler on, so the
 * stage warms a view before it comes in (the fault this check catches is a scene that builds a material only when it first draws live). A view in the first
 * window at load never enters, so with no view outside it the check is `n/a`. It walks the views listed at load: one that is made
 * later is printed as untested.
 */
export declare const check: Check;
