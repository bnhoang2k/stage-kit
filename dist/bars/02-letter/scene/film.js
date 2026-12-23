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
