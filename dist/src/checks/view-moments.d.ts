import type { GateCtx, GateState, ListedView } from "./check.js";
import type { PageHandle } from "./harness.js";
import { type SeekPage } from "./view-page.js";
/** One moment of one view, as `walkMoments` found it. */
export type ViewMoment = {
    /** "at the end of beat "x"", "at p = 0.5 of hand-off "y"", or "after load". */
    label: string;
    /** The beat whose end this moment is, or null. */
    beat: string | null;
    /** What the view's lenses reported for the picture of this moment (empty with no lens), or null when the view was not drawn then (`pictured`). */
    reports: GateState["views"][number]["lens"] | null;
    /**
     * The view's scheduler mode at this moment, or "gone" when the page has no such view then. Only `update` draws. "replaced": the moment is a
     * quarter point of a hand-off that a later one on the view has replaced.
     */
    mode: string;
    /**
     * True for the one read after load of a view with no beat that plays by itself and no hand-off. It is no moment to judge or time: it says only
     * whether the view has a lens.
     */
    probe: boolean;
    /** For a quarter point of a hand-off, the run and progress its still holds (`handoffStill`), so a check can draw the moment again. Null otherwise. */
    still: {
        handoff: string;
        p: number;
    } | null;
};
/** The ends of the beats view `o` plays by itself, in page-clock ms: from the start, or with `--log` from the input moment that brought the view. */
export declare function endsOf(ctx: GateCtx, o: ListedView): {
    id: string;
    ms: number;
}[];
/**
 * Visits on `page` every moment a check looks at for view `o`: the end of each beat the sheet plays on its own (`endsOf`), then the quarter points of
 * each of the view's hand-offs (`handoffStill`). With `--log` the hand-offs are listed after the log's last input, so one that a late input makes is
 * there. A view the scheduler does not update then (a second heavy one, a held one) is not drawn, and its moment says so (`reports` null): what it
 * last reported is an older picture's. So are the quarter points of a hand-off that a later one replaced, or that went with its view. A view that
 * stands with no run left has dropped one that threw, and the walk throws: the view would be read with old reports. `beatsOnly` leaves out the
 * hand-offs.
 */
export declare function walkMoments(ctx: GateCtx, page: SeekPage, o: ListedView, visit: (m: ViewMoment) => void | Promise<void>, beatsOnly?: boolean): Promise<void>;
/**
 * Holds each hand-off of a wanted view on page `h` at the quarter points of its progress, with its view in the middle of the window, and calls `visit`
 * at each. One whose view the scheduler does not update there shows nothing and is passed over. The stage's live loop is halted from the first.
 */
export declare function walkStills(h: PageHandle, wants: (id: string) => boolean, visit: () => Promise<void>): Promise<void>;
/** The view's target at each of its lights, at the end of a beat: the largest colour channel of each, and whether the target and the device hold floats. */
type LightRead = {
    float: boolean;
    device: boolean;
    values: {
        x: number;
        y: number;
        value: number;
    }[];
};
/** What one view showed at its moments: its beat ends first, then its hand-offs. `threw`: the walk ended with this error after the moments listed. */
type ViewRead = {
    moments: (ViewMoment & {
        light: LightRead | null;
    })[];
    threw?: {
        error: unknown;
    };
};
/**
 * What `hdr-headroom` and `lens-focus` judge, read once for the two: every wanted view at its moments (`walkMoments`), on a page of its own. The view
 * is in the page's own window, in the middle of it, so one heavy view at a time is there to draw, and a page of sections as tall as the window keeps
 * its layout. A lens may first draw late, in a second beat or in the far side of a hand-off, so the views the walk saw no lens in are looked at too,
 * but on one page for all of them: only one that shows a lens there, or was not drawn, gets its own. A view nothing asks about is left out.
 */
export declare const viewReads: (ctx: GateCtx) => Promise<Map<string, ViewRead>>;
export {};
