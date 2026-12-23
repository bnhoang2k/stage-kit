import type { SeamMeasurement } from "../checks/film.js";
import type { FilmSidecar } from "../film/sidecar.js";
/** The moments a restamp compares, seconds: one a second over the take. The seam check's five say whether a swap jumps; a claim that the whole film still holds needs the whole film. */
export declare const restampMoments: (take: number) => number[];
export type RestampOpts = {
    root: string;
    page: string;
    look?: string;
};
/** The two parts that open a browser, so a test can stand in for them. */
export type RestampParts = {
    measure(page: string, look: string, moments: number[]): Promise<SeamMeasurement[]>;
    warm(look: string, side: FilmSidecar): Promise<number[]>;
};
export type RestampResult = {
    ok: boolean;
    fresh: boolean;
    worst: number;
    moments: number;
    failures: string[];
};
/**
 * For a film whose code changed and whose picture did not: compares the page as it draws now with the recorded video, one moment a second, and only when
 * every one is inside the seam check's limit writes the new checksum and a fresh warm list into the sidecar. The videos and the commit they were recorded
 * at stay as they are. A picture that moved writes nothing: re-record it (`stage-kit film`).
 */
export declare function filmRestamp(opts: RestampOpts, parts?: RestampParts): Promise<RestampResult>;
