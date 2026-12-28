import type { FilmOpts } from "../../../src/index.js";
/** The looks that have a recording: `take` is the page with no `?look=`. Each has `film/<look>.av1.mp4`, `.h264.mp4` and `.json` beside the page. */
export declare const FILM_LOOKS: readonly ["take", "kit-sun"];
export type FilmLook = (typeof FILM_LOOKS)[number];
/** The film for the page's `?look=` (null: none given). A name that is not a look draws the page as it is without one, film and all; `real` by its
 * name is the take with no film (null). */
export declare function filmLook(look: string | null): FilmLook | null;
/** The video files and the sidecar of one look, relative to the page; AV1 first, H.264 where AV1 does not play. `code` is the page's to add. */
export declare function filmSources(look: FilmLook): Omit<FilmOpts, "code">;
