import type { Check } from "./check.js";
/** The looks that have a recording in `film/`: a `<look>.json` sidecar beside the videos (`code.json` is the checksum, not a look). */
export declare function filmLooks(pageFile: string): string[];
/** The look the page's address names (`?look=`), or `take`: the page with no look. */
export declare function lookOf(url: string): string;
/**
 * The seam limit, 0..255: the largest difference at their worst tenth that the swap may show, at any moment of any look.
 * src: measured on a desktop GPU in a headless Chromium window sized so the box is the video's 1920 x 1200, at 2, 16.5, 24, 30 and 40 s on `take` and `kit-sun`. The ten numbers were
 * take 5.76, 11.59, 5.59, 6.08, 6.07 and kit-sun 5.76, 12.93, 5.67, 8.31, 6.08, the same on a second run (the seek is exact). The worst is 12.93
 * (kit-sun at 16.5 s). The limit is the worst plus a quarter: 12.934 * 1.25 = 16.17. What the number holds is the video's softer detail (AV1 at crf 42);
 * the mean colour offset of every moment is under 0.8 of 255 in each channel. For scale, the planted fault of one video frame late reads 32.08 at 24 s.
 */
export declare const SEAM_LIMIT = 16.17;
/** The moments the seam is measured at, in seconds. */
export declare const SEAM_MOMENTS: number[];
export type SeamMeasurement = {
    look: string;
    /** The moment, seconds. */
    t: number;
    /** The video frame asked for and the one the browser showed (from the video's own `mediaTime`). */
    wantedFrame: number;
    shownFrame: number;
    /** The mean absolute difference, 0..255, over the worst tenth of the box's pixels (`worstTenthMean`). */
    worstTenth: number;
    /** Where the video sits against live, per channel (R, G, B), 0..255, signed: a colour jump shows as a mean offset. */
    offset: [number, number, number];
};
/**
 * The mean absolute difference over the worst 10% of pixels, on a 0..255 scale. `hist[s]` is how many pixels have a summed absolute difference of `s`
 * over R, G and B (0..765); a pixel's difference is `s / 3`. It takes the pixels from the largest difference down until a tenth of all are counted
 * (the last bin only in part) and averages them. A box with no pixels gives 0.
 */
export declare function worstTenthMean(hist: readonly number[]): number;
/** The failures of a seam run: a moment over the limit, and a measurement that was not of the frame asked for (so a harness slip cannot pass). */
export declare function seamVerdict(ms: readonly SeamMeasurement[], limit: number): string[];
/**
 * Measures the seam of one look: at each moment the video's frame, as the browser shows it in the film's box, against live's frame at the same
 * time (the page's own `seek`, in `?seek&stage-test&headless`, in the same window, graphics card and device scale). One page serves both: the video
 * is put over the box for the video's picture and hidden for live's. `frameShift` is the planted fault (the video frame that many after the one asked for).
 * `saveDir`: where to write each pair of pictures (a diagnostic).
 */
export declare function measureSeam(url: string, look: string, pageFile: string, moments?: readonly number[], opts?: {
    frameShift?: number;
    saveDir?: string;
    track?: Track;
}): Promise<SeamMeasurement[]>;
export declare const filmSeam: Check;
/**
 * Runs in the page before any script. `__filmRec` keeps, for each animation frame, what shows in the film's box (0 nothing yet, 1 the video, 2 live: the
 * video's own inline opacity, as `stage.film` sets it, 3 live with the video gone: the film went off) and, for each frame the video presented while it
 * showed (`requestVideoFrameCallback`), `[callback time, shown, presentedFrames, mediaTime, droppedVideoFrames, totalVideoFrames]`.
 * A 25 ms sampler adds the video's state for the hand-back check.
 */
export declare const REC_INIT: string;
/** Registers a close function with the gate (`GateCtx.track`) and returns the call that takes it back. The gate closes what is still registered when a check passes its bound. */
export type Track = (close: () => Promise<void>) => () => void;
/** A gap between two pictures shown: how long, when (ms since the first picture), in which phase. `end`: from the last picture to the take's end. */
export type Gap = {
    at: number;
    gap: number;
    phase: "video" | "live" | "swap to live" | "hand-back" | "end";
};
/** What the page's recorder saw of one video callback: `[callback time ms, shown (1) or hidden (0), presentedFrames, mediaTime s, droppedVideoFrames, totalVideoFrames]`. */
export type VideoFrame = readonly [number, number, number, number, number, number];
/** One animation frame: `[time ms, what shows]` (0 nothing, 1 the video, 2 live, 3 live with the video removed). */
export type Tick = readonly [number, number];
/** No frame over 100 ms from load to the end. */
export declare const FREEZE_LIMIT_MS = 100;
/** Frames the video may skip (the frames its time passed but it did not present) in one interval: 3 skipped frames hold a frame for 133 ms, over the 100 ms freeze limit (2 hold it for exactly 100 ms and pass). */
export declare const SKIP_LIMIT = 3;
/** The film starts within a second of the load. */
export declare const FIRST_PICTURE_LIMIT_MS = 1000;
/**
 * The pictures a run must show before its verdict means anything. src: measured on bar 02's take on a desktop GPU: the video phase lasts about 2 s and
 * presented 19 frames in it at worst (a frame cap off, the warm-up judder), live runs 40 s or more at 60 Hz or faster (thousands of frames). A run with
 * fewer shows too little to have measured: a video that never presents, or a live phase that never draws.
 */
export declare const MIN_VIDEO_PICTURES = 15;
export declare const MIN_LIVE_PICTURES = 20;
/**
 * The gaps between the pictures shown, from the page's recorder. A live picture is an animation frame while live shows (the video's element hidden, or
 * gone after the film went off). A video picture is a frame the video presented while it showed, counted by the video's own `presentedFrames` at each
 * `requestVideoFrameCallback`: a busy main thread delays the callback, not the video, so between two callbacks the video's gap is the time between them over
 * the frames it presented in that time (the mean gap of the interval: a lower bound of its longest; `videoSkips` finds the intervals that dropped frames).
 * 30 frames a second gives 33 ms whatever the delay; an interval that presented one frame in 250 ms gives 250. A gap that crosses from one kind of picture
 * to the other (the swap, the hand-back) is the time between the last picture of the one and the first of the other. The first picture starts the clock.
 * `endMs` (ms since the first picture): the take's end; the gap from the last picture to it is the last gap, so a picture that stands still to the end is one.
 */
export declare function shownGaps(ticks: readonly Tick[], vf: readonly VideoFrame[], endMs?: number): Gap[];
/** A place where the video's time passed frames it did not present: when (ms since the first picture) and how many frames. */
export type Skip = {
    at: number;
    skipped: number;
};
/**
 * The frames the video skipped, from consecutive video callbacks (no live picture between them): the frames its time passed (`mediaTime` apart, times
 * `fps`) less the frames it presented (`presentedFrames` apart). A callback delayed by a busy main thread skips nothing; a compositor that dropped frames
 * does. Two callbacks that a seek or a live stretch part (the media time goes back, or on faster than the clock) are not compared.
 */
export declare function videoSkips(ticks: readonly Tick[], vf: readonly VideoFrame[], fps: number): Skip[];
/** The pictures shown: the video's presented frames while it showed, and the animation frames live drew. */
export declare function pictureCounts(ticks: readonly Tick[], vf: readonly VideoFrame[]): {
    video: number;
    live: number;
};
/** What a freeze run saw, as numbers the rule reads (`measureFreeze` fills it from the recorder). */
export type FreezeObs = {
    gaps: Gap[];
    skips: Skip[];
    pictures: {
        video: number;
        live: number;
    };
    /** When the video was removed (ms since the first picture), or null: the film went off. */
    offAt: number | null;
    /** Milliseconds from the load to the first picture. */
    firstPictureMs: number;
    /** The take's length, ms. */
    takeMs: number;
};
/** The failures of a freeze run: too few pictures to have measured anything, a film that went off, a gap over the limit (the last gap and the swap's included), a video that skipped frames, a slow first picture. */
export declare function freezeVerdict(o: FreezeObs, limit?: number): string[];
/** What `measureFreeze` returns: the observation the rule reads, and what the report line says besides. */
export type FreezeRun = {
    obs: FreezeObs;
    /** The longest animation-frame gap of the page's main thread, by what showed. */
    rafWorst: {
        video: number;
        live: number;
    };
    /** The video's own counters at its last callback: dropped and total frames, and when (ms since the first picture) the dropped count rose. */
    quality: {
        dropped: number;
        total: number;
        droppedAt: {
            at: number;
            n: number;
        }[];
    };
    /** The display's refresh rate read from the animation frames of a blank page (Hz), 0 when not measured. */
    hz: number;
};
/**
 * Plays the whole film in a visible window and reads what the viewer saw. Opens a real browser window for about the take's length.
 * `capOff` false (the check's verdict): a normal window, the frame rate capped to the display's, as a viewer has it. `capOff` true (the check's warning): the
 * cap off, so a gap is what a frame cost; it also makes the warm-up behind the video draw back to back. Measured on a desktop GPU with bar 02's take: cap off,
 * the video shows gaps of 158 to 292 ms while the scene warms behind it.
 * `initScripts`: extra page scripts (the planted faults of the tests of this check). `track`: the gate's hook, so a check past its bound closes this window.
 */
export declare function measureFreeze(url: string, look: string, pageFile: string, opts?: {
    capOff?: boolean;
    initScripts?: string[];
    track?: Track;
}): Promise<FreezeRun>;
export declare const filmFreeze: Check;
/**
 * The processor slowdown for the hand-back check (`Emulation.setCPUThrottlingRate`), applied once live shows. The design called for 6x, but on a desktop GPU
 * (a 1096 x 900 window at device scale 1, bar 02's take) live did NOT hand back at 6x in 74 s of live play (one run), handed back
 * at 10x in one run (at 9.9 s) and not in the next (74 s), and handed back at 20x within 2 s of the slowdown in both runs that were made. 20x is the
 * smallest of 6, 10 and 20 that hands back every time. The hand-back thresholds (src/stage/film.ts) are not touched.
 */
export declare const HANDBACK_RATE = 20;
/** One look at the video, every 25 ms: when (ms), shown (1 the video is up, 0 it is not, -1 no video), whether it is paused, its time (s), whether it ended. */
export type Sample = readonly [number, number, number, number, number];
export type HandbackObs = {
    samples: readonly Sample[];
    /** The take's length, s. */
    take: number;
    /** When the processor was slowed (ms on the page's clock), or null: the page never went live, so it was not slowed. */
    slowedAt: number | null;
    rate: number;
};
/** What the samples show, in order, each state once: `video` (up), `live` (the video down after it was up) and `gone` (the video element removed). */
export declare function shownSequence(samples: readonly Sample[]): ("video" | "live" | "gone")[];
/** The failures of a hand-back run: the picture must go video, live, video (one swap, one hand-back) and the video must play to the take's end. */
export declare function handbackVerdict(o: HandbackObs): string[];
/**
 * Plays the film with the processor at full speed until live shows, then slows it by `rate` (CDP `Emulation.setCPUThrottlingRate`) and watches the
 * video's state to the end of the film. Slowing it only after the swap tests the hand-back, not the swap: a processor slow from load may never finish the warm-up.
 */
export declare function measureHandback(url: string, look: string, pageFile: string, rate?: number, track?: Track): Promise<HandbackObs>;
export declare const filmHandback: Check;
export type StaleObs = {
    /** The control run (the unchanged `film/code.json`): the video showed at first. */
    controlShown: boolean;
    /** The stale run (`film/code.json` answers another code): whether the video ever showed or played, whether one is left showing, and whether live drew. */
    videoEverShown: boolean;
    videoLeft: boolean;
    liveDrew: boolean;
    /** The console messages of the stale run that name the film. */
    messages: string[];
};
/** The failures of a stale run: the control must have shown a video, the stale page must have shown none, drawn live and said why. */
export declare function staleVerdict(o: StaleObs): string[];
/** Plays bar `look` with its `film/code.json` answered as it is (the control) and answered with another code (the stale run). */
export declare function measureStale(url: string, look: string, track?: Track): Promise<StaleObs>;
export declare const filmStale: Check;
