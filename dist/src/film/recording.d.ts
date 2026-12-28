/** How a film is recorded: what the recorder, the film checks and the restamp must agree on. Browser-safe: no node imports. */
/** 30 frames a second halves the file against 60. */
export declare const FILM_FPS = 30;
/**
 * True for a rate the recorder can step at. The page's `stepTo` goes on from its last step only on a whole 1/60 s step, so a frame must be a whole
 * number of them: at 24 a second every frame would replay from 0.
 */
export declare const recordsAt: (fps: number) => boolean;
/** What to say of a rate the recorder cannot step at. */
export declare const wrongRate: (fps: number) => string;
/**
 * The seek time of video frame `k` at `fps` frames a second, in ms, UNROUNDED: a rounded integer ms would leave the step grid and replay from 0.
 */
export declare const frameMs: (k: number, fps?: number) => number;
/** The view's element, where the take plays and the video stands. */
export declare const FILM_EL = "#letter";
/** The take's length, s. It is `TAKE` in `bars/02-letter/scene/take.ts` (no page hook gives it); `stage-kit film --take` says another. */
export declare const FILM_TAKE = 46;
/**
 * The window the film is recorded and checked in. The page's `main` is at most 1100 px wide with 16 px of padding, so a window 1096 wide gives the
 * 16:10 box 1064 x 665 CSS px, both whole numbers (a screenshot's clip is rounded to whole CSS px, so a half-pixel box would lose a row).
 */
export declare const FILM_WINDOW: {
    width: number;
    height: number;
};
/** At this device scale the box is 1920 x 1200 px, the size of the video, so a video pixel is a screen pixel. */
export declare const FILM_SCALE: number;
/** The moments the seam is measured at, in seconds (the limit on them is `SEAM_LIMIT`, src/checks/film.ts). */
export declare const SEAM_MOMENTS: number[];
/** `SEAM_MOMENTS`, or for a take too short to hold them all, as many moments spread over it. */
export declare const seamMoments: (take: number) => number[];
/** What a page with no film box is told. */
export declare const NO_FILM_BOX = "the page has no element #letter, the box a film plays in: stage-kit film and its checks are written for bar 02's page (FILM_EL, src/film/recording.ts)";
