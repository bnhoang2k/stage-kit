import type { Beat } from "../types.js";
/** src: the study's recorder: 24 frames per second. */
export declare const DEFAULT_FPS = 24;
/** src: the study's recorder: a 960 x 540 viewport at a device scale factor of 1. */
export declare const DEFAULT_SIZE: {
    w: number;
    h: number;
};
/** src: the study's recorder: a hand-off clip lasts 2 s unless told otherwise. */
export declare const DEFAULT_HANDOFF_SECONDS = 2;
export type RecordOpts = {
    /** The folder the page is served from. */
    root: string;
    /** The page, a path inside `root`. */
    page: string;
    /** Record this scene (its beats in order, or one with `beat`). */
    scene?: string;
    /** Record this hand-off, progress 0 to 1. */
    handoff?: string;
    fps?: number;
    size?: {
        w: number;
        h: number;
    };
    out: string;
    /** Scene mode: record only this beat. */
    beat?: number;
    /** Hand-off mode: the clip's length in seconds. */
    seconds?: number;
    /** Stop after this many frames. */
    frames?: number;
};
export type Recorded = {
    frames: number;
    dir: string;
    clip: string | null;
};
/** How long a beat's clip runs: its delay, its `dur` (default: the end of its last cue) and a hold of at most 1.5 s. */
export declare function beatSeconds(b: Beat): number;
/**
 * Steps a scene or a hand-off frame by frame under `?headless&stage-test` and writes numbered PNGs into `opts.out`, then `clip.mp4` when `ffmpeg`
 * is on the PATH. A scene is recorded in its own page, alone in the window (`?scene=<id>`), through `__stage.seekScene`. A hand-off is recorded
 * where it lives: its view is scrolled to the middle of the window and each frame is the view's box, with the progress pinned by `__stage.handoff`.
 */
export declare function record(opts: RecordOpts): Promise<Recorded>;
