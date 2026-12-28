/** How a film is recorded: what the recorder, the film checks and the restamp must agree on. Browser-safe: no node imports. */

/** 30 frames a second halves the file against 60. */
export const FILM_FPS = 30;

/**
 * True for a rate the recorder can step at. The page's `stepTo` goes on from its last step only on a whole 1/60 s step, so a frame must be a whole
 * number of them: at 24 a second every frame would replay from 0.
 */
export const recordsAt = (fps: number): boolean => Number.isInteger(fps) && fps > 0 && 60 % fps === 0;

/** What to say of a rate the recorder cannot step at. */
export const wrongRate = (fps: number): string => `film: --fps ${fps} does not divide 60, so a frame is no whole number of the page's 1/60 s steps; use 60, 30, 20, 15, 12 or 10`;

/**
 * The seek time of video frame `k` at `fps` frames a second, in ms, UNROUNDED: a rounded integer ms would leave the step grid and replay from 0.
 */
export const frameMs = (k: number, fps: number = FILM_FPS): number => (k * 1000) / fps;

// ---- bar 02 ----
// The kit has one bar with a film, and these are its facts. A film of another page needs them said by that page or its bar, which nothing does yet.

/** The view's element, where the take plays and the video stands. */
export const FILM_EL = "#letter";
/** The take's length, s. It is `TAKE` in `bars/02-letter/scene/take.ts` (no page hook gives it); `stage-kit film --take` says another. */
export const FILM_TAKE = 46;
/**
 * The window the film is recorded and checked in. The page's `main` is at most 1100 px wide with 16 px of padding, so a window 1096 wide gives the
 * 16:10 box 1064 x 665 CSS px, both whole numbers (a screenshot's clip is rounded to whole CSS px, so a half-pixel box would lose a row).
 */
export const FILM_WINDOW = { width: 1096, height: 900 };
/** At this device scale the box is 1920 x 1200 px, the size of the video, so a video pixel is a screen pixel. */
export const FILM_SCALE = 1920 / 1064;
/** The moments the seam is measured at, in seconds (the limit on them is `SEAM_LIMIT`, src/checks/film.ts). */
export const SEAM_MOMENTS = [2, 16.5, 24, 30, 40];
/** `SEAM_MOMENTS`, or for a take too short to hold them all, as many moments spread over it. */
export const seamMoments = (take: number): number[] =>
  SEAM_MOMENTS.every((t) => t < take) ? SEAM_MOMENTS : SEAM_MOMENTS.map((_, i) => ((i + 0.5) * take) / SEAM_MOMENTS.length);
/** What a page with no film box is told. */
export const NO_FILM_BOX = `the page has no element ${FILM_EL}, the box a film plays in: stage-kit film and its checks are written for bar 02's page (FILM_EL, src/film/recording.ts)`;
