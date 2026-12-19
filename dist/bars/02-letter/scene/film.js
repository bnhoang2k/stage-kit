/** The looks that have a recording: `take` is the page with no `?look=`. Each has `film/<look>.av1.mp4`, `.h264.mp4` and `.json` beside the page. */
export const FILM_LOOKS = ["take", "kit-sun"];
/** The film's look for `?look=` (null: none), or null when that look has no film. */
export function filmLook(look) {
    if (look === null || look === undefined)
        return "take";
    return FILM_LOOKS.includes(look) && look !== "take" ? look : null;
}
/** The video files and the sidecar of one look, relative to the page; AV1 first, H.264 where AV1 does not play. `code` is the page's to add. */
export function filmSources(look) {
    return {
        sources: [
            { src: `film/${look}.av1.mp4`, type: "video/mp4; codecs=av01.0.08M.08" },
            { src: `film/${look}.h264.mp4`, type: "video/mp4; codecs=avc1.640028" },
        ],
        sidecar: `film/${look}.json`,
    };
}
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
export function filmOn(look, query, reduced = false) {
    if (filmLook(look) === null)
        return false;
    if (query.has("film-warm"))
        return "measure";
    return !(query.has("headless") || query.has("seek") || query.has("stage-test") || reduced);
}
