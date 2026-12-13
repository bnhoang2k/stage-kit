import type { PageClock } from "../clock/page-clock.js";
import type { FilmState } from "./film.js";
/** What a page gives `stage.film`. `sources` are tried in order, so the codec the browser plays best comes first. */
export type FilmOpts = {
    sources: {
        src: string;
        type: string;
    }[];
    /** The sidecar's URL (`film/take.json`), relative to the page. */
    sidecar: string;
    /** The checksum of the take's code the page was built with. A promise lets the page call `stage.film` before it has fetched it. */
    code: string | Promise<string>;
};
export type FilmHandle = {
    state(): FilmState;
    /** Takes the video away and lets live play from where the video stood. */
    dispose(): void;
};
/** What the film asks of the film view, read each tick. */
export type FilmViewInfo = {
    /** The scene is made, the box is read and the scheduler lets it update: a frame can draw it now. */
    ready: boolean;
    /** The scheduler's decision on the view in the last frame: "update", "park", "hold". */
    mode: string;
};
/** The part of the stage the film reaches. The stage supplies it; this file touches no stage state itself. */
export type FilmHost = {
    clock: PageClock;
    /** False when the browser has no WebGL2: the stage draws nothing, so the video plays the whole film and is never taken back. */
    live: boolean;
    /** The film view, or null until the page makes it. */
    view(): FilmViewInfo | null;
    /** True when another view than the film view is on the page: its frames must still draw while the video shows. */
    others(): boolean;
    /** The page's own pending work (`Stage.pending`) has settled. */
    pendingDone(): boolean;
    /**
     * Runs one stage frame of `real` seconds. `draw` false updates and draws nothing. With `warmAt` (seconds), the film view is let go for this
     * one frame at that moment of its run and drawn; the result says whether it was.
     */
    frame(real: number, draw: boolean, warmAt?: number): boolean;
    /** The film view's hand-off run: its length in seconds and where it stands (seconds), or null when the view has none. */
    run(): {
        dur: number;
        at: number;
    } | null;
    /** Where the film view's run stands, seconds, or null when it has none. `run().at` without the allocation: live frames read this. */
    runAt(): number | null;
    /** Puts the run at `seconds` and holds it there, or (null) lets it go on from where it stands. */
    pinRun(seconds: number | null): void;
    /** The view's scene draws again from the next frame (its target holds nothing of the film). */
    redraw(): void;
    /** Wakes a sleeping stage loop: the video plays again (a park ended, a seek landed), so the film has frames to run. */
    wake(): void;
    log(message: string): void;
};
export type FilmRun = {
    readonly el: HTMLElement;
    state(): FilmState;
    /** The stage hands its frames to `tick` while this is true. */
    drives(): boolean;
    /** The film view's scene is held now: no update, no draw, its run does not step. */
    holds(): boolean;
    /** The moment the film view's scene draws at in this frame (warm-up), or null for the page's own clock. */
    warmAt(): number | null;
    /**
     * The video stands still and nothing waits on a frame: it has ended, or the view is parked and the video paused with it. The film view and its run
     * change nothing then, so the stage may sleep as it does on a quiet page. The video's `playing` and `seeked` events and the end of a park wake it.
     */
    resting(): boolean;
    /** One frame. `now` is the frame's timestamp (ms), `real` its length in seconds; `spanned` says it spans a hidden tab or a lost context, which is a pause, not a slow frame. */
    tick(now: number, real: number, spanned: boolean): void;
    /** Ends the film for `why` (logged once): the video goes and the page plays live from where the video stood. */
    off(why: string, quiet?: boolean): void;
    dispose(): void;
};
/**
 * Starts a film on `el`. The video begins at once; the sidecar is read beside it, and a stale or missing one ends the film
 * (`off`). The stage drives the rest through `tick`.
 */
export declare function createFilmRun(el: HTMLElement, opts: FilmOpts, host: FilmHost): FilmRun;
