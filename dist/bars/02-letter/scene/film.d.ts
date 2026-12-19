import type { FilmOpts } from "../../../src/index.js";
/** The looks that have a recording: `take` is the page with no `?look=`. Each has `film/<look>.av1.mp4`, `.h264.mp4` and `.json` beside the page. */
export declare const FILM_LOOKS: readonly ["take", "kit-sun"];
export type FilmLook = (typeof FILM_LOOKS)[number];
/** The film's look for `?look=` (null: none), or null when that look has no film. */
export declare function filmLook(look: string | null | undefined): FilmLook | null;
/** The video files and the sidecar of one look, relative to the page; AV1 first, H.264 where AV1 does not play. `code` is the page's to add. */
export declare function filmSources(look: FilmLook): Omit<FilmOpts, "code">;
/**
 * What the take's own warm-up does (`makeFlightSide`'s `filmOn`):
 * - `false`: today's (compile every place and draw it once, blocking, before the first frame).
 * - `true`: the film plays, so the stage warms the scene behind the video and the page does not block on it. The scene keeps its own non-blocking
 *   build for the case that the film goes off later.
 * - `"measure"`: only the recorder's warm pass (`?film-warm`, src/cli/film-record.ts): nothing is compiled ahead, not even by that build, so every
 *   program shows as a rise from the cold count and lands on the sidecar's warm list. It works under `?seek&stage-test&headless`, where the stage
 *   makes no video; a bar that does not know `?film-warm` ignores it.
 * The film's own modes (`?headless`, `?seek`, `?stage-test`, reduced motion) never play it, so there the answer is `false` (or `"measure"`).
 */
export declare function filmOn(look: string | null | undefined, query: URLSearchParams, reduced?: boolean): boolean | "measure";
