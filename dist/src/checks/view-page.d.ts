import type { InputEvent } from "../stage/input-log.js";
import type { GateCtx, GateState, Place } from "./check.js";
import type { PageHandle } from "./harness.js";
type View = GateState["views"][number];
/**
 * True when the view's target holds a picture of the last frame: the scheduler let its scene update, and there is a target to draw into. `drawn` says
 * less, only that the box is in the drawn band: a view that a hold or a heavier neighbour keeps from updating is `drawn` too, with an old picture in
 * its target or none.
 */
export declare const pictured: (v: View | undefined) => boolean;
/** The `untested` phrase for a view with no picture to judge, in scheduler mode `mode` ("gone": the page has no such view). */
export declare const unpictured: (id: string, mode?: string) => string;
/** The view `id` of the page's state now. */
export declare const viewOf: (h: PageHandle, id: string) => Promise<View | undefined>;
/** Scrolls view `id` to the middle of the window, at once. One that stands there stays. */
export declare const centre: (h: PageHandle, id: string) => Promise<void>;
/**
 * Opens a page and brings it to view `id`, found at `place`: the walk's own way down for one the page makes only when it is scrolled to, or the log
 * played to the input that brought it. The view is then in the middle of the window with three frames drawn, or, with a log, where the viewer had it if
 * it is drawn there. `view` is its state then; whether it has a picture is for the caller to ask (`pictured`).
 * `open`: opens the page, for a check that changes something on it before the first view shows.
 */
export declare function openAtView(ctx: GateCtx, id: string, place: Place, open?: () => Promise<PageHandle>): Promise<{
    h: PageHandle;
    view: View | undefined;
}>;
/** A page a check seeks, to read view after view, or one, at moments of the page clock. */
export type SeekPage = {
    h: PageHandle;
    /** Its state before the first seek. */
    start: GateState;
    /** The inputs every seek replays for view `id`, from time 0: with a log the log, without one the scroll that shows the view and what the page set of its own. */
    input(id: string): Promise<InputEvent[]>;
    /**
     * Seeks to `ms` with the inputs of view `id` and returns the state then. A seek starts at the top of the page, where a view further down is out of
     * the window and holds an old picture, so the scroll to the view is replayed at time 0. With a log the view is where the log leaves it; when that is
     * out of sight, the scroll to it takes the place of the log's own.
     */
    seek(id: string, ms: number): Promise<GateState>;
};
/**
 * Opens a page to seek, with every view of `places` on it: brought there live as a viewer would (`openAtView`), the last one last, or with a log by its
 * scrolls (`reach`), for each seek replays the rest of the log.
 */
export declare function openToSeek(ctx: GateCtx, places: readonly (Place & {
    view: {
        id: string;
    };
})[]): Promise<SeekPage>;
export {};
