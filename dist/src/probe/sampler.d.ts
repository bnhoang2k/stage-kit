/** src: the source site's frame-time probe (commit 1cc8568), `DROP_FACTOR`: a dropped frame is an interval over 1.5 x the run's median. */
export declare const DROP_FACTOR = 1.5;
/** How long hand mode samples, ms. src: the source site's frame-time specs (commit 1cc8568), `SAMPLE_MS`: 10 s of frames. */
export declare const SAMPLE_MS = 10000;
/** src: the source site's frame-time spec (commit 1cc8568, header comment): "no long task over 100 ms". The Long Tasks API reports from 50 ms, so the count filters. */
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
/** The limits named in every written result. */
export declare function limitsFor(source: LongTaskSource): string[];
/** The WebGL renderer name: the unmasked string when the browser gives it, else the plain RENDERER string. */
export declare function rendererName(): string;
export type Sampler = {
    start(): void;
    /** The result, with the window heights read at start and at stop. */
    stop(): ProbeResult & {
        heights: {
            start: Heights;
            end: Heights;
        };
    };
    /** How this browser counts long tasks. */
    readonly longTaskSource: LongTaskSource;
};
/** `env` gives the stage's pixel ratio and render scale at stop time. */
export declare function createSampler(env: () => {
    dpr: number;
    scale: number;
}): Sampler;
