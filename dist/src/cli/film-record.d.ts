export type Codec = "av1" | "h264";
/** 30 frames a second halves the file against 60. */
export declare const FILM_FPS = 30;
/** Bar 02's take is 46 s. It must equal `TAKE` in `bars/02-letter/scene/take.ts` (no page hook exposes it); `--take` says another length. */
export declare const DEFAULT_TAKE = 46;
/**
 * The seek time of frame `k`, in ms: `k * 100 / 3`, passed on UNROUNDED. The page's `stepTo` goes on from its last step only when the time is a
 * whole number of 1/60 s steps (50/3 ms); a rounded integer ms would silently replay from 0 for every frame.
 */
export declare const frameMs: (k: number) => number;
/** The seconds at which the program count first rises above what it was before (`baseline`, the count taken before the first frame is drawn; none is 0). */
export declare function warmList(series: {
    t: number;
    programs: number;
}[], baseline?: number): number[];
/** The frame a rerun starts at: the first one with no file. */
export declare function resumeFrame(have: Set<number>): number;
/**
 * The video filter chain: crop to even sides (yuv420p needs them), then turn the sRGB pictures into BT.709 limited-range YUV explicitly. Without the
 * `scale` step ffmpeg uses its default BT.601 matrix and leaves the video untagged, and browsers decode untagged HD video as BT.709, so hues would shift.
 * `format` after `scale` makes this `scale` do the conversion, not a later automatic one.
 */
export declare const FILM_VF = "crop=trunc(iw/2)*2:trunc(ih/2)*2,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p";
/** The longest time between two keyframes of a film, seconds (`encodeArgs`). */
export declare const KEYFRAME_S = 1;
/**
 * The ffmpeg arguments that follow the input, ending with `out`. Even sides come from the caller's `-vf`. AV1 uses SVT-AV1 at preset 8 and H.264 uses
 * x264 slow. Measured on bar 02's 46 s take at 1920 x 1200: AV1 crf 42 is 8.5 MB, H.264 crf 30 is 10.3 MB (crf 34 and 26 gave 16.7 and 18.5 MB, too close to the 20 MB cap for a look with more grain or detail).
 * A keyframe at least every second (`KEYFRAME_S`): the hand-back seeks the video to where live stood, and a seek decodes from the keyframe before it.
 * With the encoders' own default the keyframes stood 5.4 s (AV1) and up to 8 s (H.264) apart. SVT-AV1 takes `-g` as its gop size (its log says
 * "gop size 30"). On bar 02's take, 1 s grew the AV1 file by 5% (8.4 to 8.9 MB) and the H.264 file by 10% (10.4 to 11.4 MB).
 */
export declare function encodeArgs(codec: Codec, fps: number, out: string): string[];
export type FilmOpts = {
    /** The folder the page is served from, and the repo root the bar is in. */
    root: string;
    /** The page, a path inside `root`: `bars/<bar>/index.html`. */
    page: string;
    /** `take` or none is the page as it is; another name is `&look=<name>`. */
    look?: string;
    fps?: number;
    /** The take's length in seconds. */
    take?: number;
    el?: string;
    /** Where the PNG frames and `programs.json` go. Default: a folder in the machine's temp folder, keyed by bar and look. */
    framesDir?: string;
    /** Stop recording frames cleanly after this many seconds; a rerun resumes. */
    budgetS?: number;
    /** Run the warm pass alone: play the whole take once without pictures and save when the renderer's program count rises. */
    warm?: boolean;
    /** Encode this one codec (all frames and the warm pass must exist). */
    encode?: Codec;
    /** Keep the frames at the end of an all-in-one run; without it they are deleted. */
    keepFrames?: boolean;
};
export type FilmResult = {
    frames: number;
    total: number;
    encoded: Codec[];
    sidecar: string | null;
    framesDir: string;
};
/**
 * Records a bar's take from the page's own seek (`?seek&stage-test&headless`), frame by frame, and encodes it. It runs in stages that a rerun carries on from,
 * because a full take is ~1,380 frames of 1920 x 1200:
 * 1. Frames. Each is `stepTo(k * 100 / 3)` (forward from the last frame, so the cost is one frame, not a replay) and a PNG of the view's box, in `framesDir`.
 *    `budgetS` stops after that long; a rerun starts at the first missing frame (a fresh seek to the frame before it, then `stepTo` on).
 * 2. The warm pass (`warm: true`). One fresh page (with `?film-warm`, see `WARM_FLAG`) plays the whole take from 0 with no pictures and samples the program count after every frame. It is
 *    separate from the frames, so the warm list is one continuous series and never depends on how the recording was staged.
 * 3. One encode (`encode: "av1" | "h264"`), from the whole directory of frames. Each ends by writing the sidecar (it needs the warm pass).
 * With none of `budgetS`, `warm` and `encode`, it does all of them and then deletes the frames.
 */
export declare function filmRecord(opts: FilmOpts): Promise<FilmResult>;
/**
 * The recorder's own query flag for the warm pass (and only that): `?film-warm`. A bar's page that has a film treats it as "do not compile ahead of the first
 * draw" (bar 02: `makeFlightSide`'s `filmOn: "measure"`), so each program first built while the take plays shows as a rise from the cold count. Without it the
 * page's own load-time warm-up has compiled them all before the baseline is read and the list would name only what that warm-up missed. The stage still makes no
 * video under `?seek`. A page that does not know the flag ignores it.
 */
export declare const WARM_FLAG = "film-warm";
