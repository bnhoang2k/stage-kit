/** A dropped frame is an interval over 1.5 x the run's median. */
export declare const DROP_FACTOR = 1.5;
/** How long hand mode samples, ms: 10 s of frames. */
export declare const SAMPLE_MS = 10000;
/**
 * The longest play mode goes on, ms: a page that never comes to rest stops here. Bar 02's take is 46 s of page time, and page time falls behind
 * the wall once a frame takes over 50 ms (the page clock's MAX_DT), so this leaves room for a device that draws only 6 frames a second.
 */
export declare const PLAY_LONGEST_MS = 180000;
/**
 * The longest views mode goes on, ms, so a walk that cannot end still posts a result. A beat and its default 3 s hold are about 5 s of page time, which
 * takes three times as long where only 6 frames a second are drawn: this is room for some 120 of them on a fast device and 40 on such a one. A view left
 * when it runs out is named in the result.
 */
export declare const WALK_LONGEST_MS = 600000;
/** How long views mode waits on a view the stage holds or parks before it walks the others first, s of page time: longer than another view's beat and its default 3 s hold. */
export declare const HELD_FIRST_S = 5;
/**
 * How long it waits on such a view the second time, with every other view walked, s of page time. What another view held it for is over then, so this is
 * for a hold the page ends by itself. A view held for good (by a rule of the page's, or a lower priority than a second heavy view) is named in the result.
 */
export declare const HELD_LONGEST_S = 15;
/** How long a `scroll` beat and the page's scroll must stand still before the walk calls the beat over, s of page time: an eased scroll moves on every frame until it is there. */
export declare const SCROLL_REST_S = 1;
/** How long a page must rest before play mode calls the play over, s of page time: a shorter still moment is a pause inside it. */
export declare const PLAY_REST_S = 1;
/** The longest task a run may show, ms: no long task over 100 ms. The Long Tasks API reports from 50 ms, so the count filters. */
export declare const LONG_TASK_MS = 100;
export type ProbeResult = {
    p50: number;
    p95: number;
    dropShare: number;
    frames: number;
    /** The largest scroll change between two sampled frames, CSS px. The riding canvas's margin is set from it, against scroll lag on iOS. */
    maxScrollStep: number;
    longTasks: number;
    renderer: string;
    dpr: number;
    scale: number;
    device: string;
    page: string;
    at: string;
};
/** The three window heights a phone can disagree on, CSS px. Logged at sample start and end, so a phone run shows which one the stage should size from. */
export type Heights = {
    clientHeight: number;
    innerHeight: number;
    visualViewport: number | null;
};
/** The window heights now. `visualViewport` is null where the browser has none. */
export declare function readHeights(): Heights;
export type ProbeContext = Pick<ProbeResult, "longTasks" | "renderer" | "dpr" | "scale" | "device" | "page" | "at">;
/** Where the long-task count came from: the browser's observer, or rAF intervals over LONG_TASK_MS (iOS Safari has no Long Tasks API). */
export type LongTaskSource = "observer" | "frame-gap";
/** The largest |change| between two neighbouring scroll positions (CSS px), or 0 with fewer than two. */
export declare function maxScrollStep(positions: number[]): number;
/** Turns rAF intervals (ms) into a result. A frame is dropped when its interval is over DROP_FACTOR x the median (not the mean). */
export declare function summarize(intervals: number[], ctx?: Partial<ProbeContext>, scrolls?: number[]): ProbeResult;
/** The limits named in every written result; a play run's has one more. */
export declare function limitsFor(source: LongTaskSource, play?: boolean): string[];
/** The WebGL renderer name: the unmasked string when the browser gives it, else the plain RENDERER string. */
export declare function rendererName(): string;
/** Where a run's numbers end, when it is stopped later than that. */
export type Mark = {
    frames: number;
    longTasks: number;
};
export type Sampler = {
    start(): void;
    /** The numbers so far. */
    mark(): Mark;
    /** The result, with the window heights read at start and at stop. With `upTo`, the frames after that mark are in no number. */
    stop(upTo?: Mark): ProbeResult & {
        heights: {
            start: Heights;
            end: Heights;
        };
    };
    /** The last run's intervals, one per frame, ms to one decimal: the finer digits are the timer's noise, and they fill the file. */
    frameMs(): number[];
    /** How this browser counts long tasks. */
    readonly longTaskSource: LongTaskSource;
};
/** `env` gives the stage's pixel ratio and render scale at stop time. */
export declare function createSampler(env: () => {
    dpr: number;
    scale: number;
}): Sampler;
