/** What a recorded film video says about itself, saved next to it as `film/take.json`. Browser-safe: no node imports. */
export type FilmSidecar = {
    take: number;
    fps: number;
    size: {
        w: number;
        h: number;
    };
    look: string;
    commit: string;
    /** The checksum of the take's code when the video was recorded (see `filmCode` in `code.ts`). */
    code: string;
    warm: number[];
};
/** A video recorded from older take code is stale: it is fresh only when its code matches the build's. */
export declare function isFresh(side: FilmSidecar, code: string): boolean;
