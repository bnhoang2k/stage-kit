import type { Check } from "./check.js";
import { type ViewMoment } from "./view-moments.js";
/**
 * The most the lens may take on the graphics card for one picture, ms.
 * src: a quarter of a 60 fps frame. Bar 02's slowest checked moment took 2.57 to 2.62 ms and its whole film at most 2.90 ms on an M2 Max at
 * 1728 x 1080, full level, 2026-12-23. The owner agreed to it that day. The planted fault, a disc of 540 samples, took 7.26 ms.
 */
export declare const SPEED_LIMIT_MS = 4;
/** src: bar 02's four moments take 12 to 13 s in all, opening the page and 20 draws each, on an M2 Max, 2026-12-23. A hang guard, not a tolerance: a hidden page's card never answers. */
export declare const SPEED_WAIT_MS = 60000;
/** One failure, naming the slowest of `times`, when any is over `limit` ms. Written so that a time that is no number fails too. */
export declare function speedVerdict(times: readonly {
    at: string;
    ms: number;
}[], limit: number): string[];
/**
 * In the page: draws the moment it stands at again, one draw a frame as in play, until `draws` of them have a time, and gives the ms of each (a
 * draw's lens passes summed). A round in which a time is missing is drawn again, five rounds at most. Null when `waitMs` passed first.
 */
export declare function drawAgain({ view, still, draws, waitMs }: {
    view: string;
    still: ViewMoment["still"];
    draws: number;
    waitMs: number;
}): Promise<{
    ms: number[];
    high: number | null;
    levels: string[];
} | null>;
/**
 * Passes when the lens (`createLens`) takes at most `SPEED_LIMIT_MS` on this machine's graphics card at each moment of `walkMoments`, in a box
 * 1080 device pixels high: the median of 20 draws, the lens's passes alone, at its full level (`?lens=full`, for a page that reads it). It opens
 * the page on the card, not in software, and each view at its own pixel ratio. It times the lens on an otherwise idle card: it says nothing of the
 * rest of the frame, nor of a phone. A lens at its light level is judged against the same limit; the warning line names the level. It fails too, as
 * not timed, on a drawn lens moment with no time, a view's lens timed at no moment and a view the walk never visits. A view not drawn or replaced is
 * untested. Software drawing, a browser with no timer and a page with no lens are `n/a`.
 */
export declare const check: Check;
