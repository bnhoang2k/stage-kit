import type { InputEvent } from "../stage/input-log.js";
import type { PageHandle } from "./harness.js";
/** The names of the checks the gate runs, in the order the gate runs them. */
export type CheckName = "no-screen-writes" | "renderer-hygiene" | "occluded" | "swim" | "seek-twice" | "stock-drift" | "scheduler" | "own-loop" | "cue-source" | "endpoint-identity" | "reverse-mirror" | "page-seek" | "scrub-symmetry" | "hdr-headroom" | "first-frame-spike" | "reduced-collapse" | "rest" | "film-seam" | "film-freeze" | "film-handback" | "film-stale";
/**
 * What a check found. A failure line starts with the check's name. A warning does not fail the gate. `na` says why the page has nothing for
 * the check to test (no hand-off, no declared light): the gate prints it as `n/a: <name>: <why>`. `n/a` is not a skip: the check ran and found no subject.
 * `untested`: something the check should have compared and did not (a logged gap left out), one phrase each; the gate prints `untested: <name>: <phrase>`.
 */
export type Finding = {
    failures: string[];
    warnings?: string[];
    na?: string;
    untested?: string[];
};
/** What a check that tests subjects (views or hand-offs) one by one found. */
export type SubjectFinding = Finding & {
    /**
     * The ids of the subjects this check really read, compared or sampled. A subject the page showed that is neither here nor in `none` is printed as
     * `untested`, and a view `--views` names that no such check tested fails the run.
     */
    tested: string[];
    /** The subjects with nothing for this check to test, each with the reason (a view with no declared light). */
    none?: Record<string, string>;
};
/** A file a page or tour lists as allowed to call the browser's loop functions: only a DOM-only tween outside any scene may be on it. */
export type Exemption = {
    file: string;
    reason: string;
};
export type GateCtx = {
    /** Opens the page under test with the gate's flags (`?stage-test&headless`), the gate's init scripts and `extra` query text. */
    open(extra?: string): Promise<PageHandle>;
    /**
     * Opens the page, then scrolls to each stop in turn and calls `visit` there with three stage frames drawn. Closes the page. With `--log`, the
     * walk runs once for each of `stops()`: a fresh page plays the log (`playLog`) to that stop first, so a view the log's inputs open is up while
     * the page is walked.
     */
    walk(visit: (h: PageHandle, y: number) => Promise<void>): Promise<void>;
    /**
     * With `--log`: every view the log reaches or opens (`playLog` on a page of its own, run once per gate run), each with its state when first
     * listed, the input moments fed by then, and the moments fed when it was first exercised. With `--views`, the play stops once every named view
     * has been exercised. Null without a log.
     */
    opened(): Promise<Opened[] | null>;
    /**
     * The points a live check plays the log to: `[null]` without a log (the page as it loads); with one, each count of fed input moments at which a
     * wanted view is first exercised (`Opened.active`, or `fed` for a view never exercised while the log played).
     */
    stops(): Promise<(number | null)[]>;
    /** Opens the page (as `open`) and, for a stop other than null, plays the log to it (`playLog` with `upto`). */
    openAt(stop: number | null, extra?: string): Promise<PageHandle>;
    exemptions: readonly Exemption[];
    /** The exemptions that let something through so far. The gate warns about the rest: an entry nothing needs hides the next real use. */
    usedExemptions: Set<Exemption>;
    /**
     * The page's address as a viewer opens it: the page's own query plus `extra`, and none of the gate's flags (`?stage-test&headless`). For the
     * film checks, which need the page as a visitor gets it (the film is off under the gate's flags) and open it in a browser of their own.
     */
    url(extra?: string): string;
    /**
     * Registers a way to close something the check opened outside the gate's own pages (a browser of its own). Returns the call that takes it back.
     * A check that passes the gate's bound (`--check-limit-s`) has everything still registered closed, so its pages and windows do not outlive the gate.
     */
    track(close: () => Promise<void>): () => void;
    /** The page file under test, as an absolute path. The film checks read the `film/` folder beside it. */
    pageFile: string;
    /** The moment `--seek-ms` names, in milliseconds, or null: the seek checks then go to each beat's midpoint and end, read from the page's cue sheets. */
    seekMs: number | null;
    /** The views the per-view checks look at (`--views`), or null for every view. */
    views: string[] | null;
    /** True when view `id` is one the run looks at. */
    wants(id: string): boolean;
    /**
     * `--all`: a check that compares many parts (page-seek: every element at every moment) reports every difference it finds instead of stopping
     * at the first. A diagnostic only: it changes how much a failure prints, never whether the check fails.
     */
    all: boolean;
    /**
     * The input log `--log` names (events as `__stage.log()` returns them), or null. A replay check loads it with `input(events)` before it seeks,
     * after `reach` has made the views and flag listeners that mount only when their section is reached.
     */
    log: InputEvent[] | null;
};
/**
 * A check. `subject` says what it tests one by one: the page's views, its hand-offs, or nothing smaller than the page. A view or hand-off check must
 * say which subjects it tested, so the compiler stops one that forgets.
 */
export type Check = {
    name: CheckName;
    subject: "view" | "handoff";
    run(ctx: GateCtx): Promise<SubjectFinding>;
} | {
    name: CheckName;
    subject: "page";
    run(ctx: GateCtx): Promise<Finding>;
};
/** src: the gate's own bound for a page to show its stage (`waitForStage` in `gate.ts`): 15 s. Every frame wait uses the same bound. */
export declare const FRAME_WAIT_MS = 15000;
/** Thrown when the stage draws no frame within `FRAME_WAIT_MS`. `where`, when given, says which page and phase stalled and what it had then. */
export declare class NoFrameError extends Error {
    constructor(where?: string);
}
/**
 * Waits for `n` new stage frames, counted by the page clock `t` moving. It asks the loop through the original `requestAnimationFrame`, so no
 * gate wrapper sees it. It throws `NoFrameError` when the clock has not moved for `FRAME_WAIT_MS` with no work pending (`Stage.pending`: a
 * clock held by the pending barrier is not stalled).
 */
export declare function waitFrames(h: PageHandle, n: number): Promise<void>;
/** The shape of `window.__stage.state()` that the checks read. */
export type GateState = {
    t: number;
    /** The pending barrier (`Stage.pending`): works not settled now, and works dropped as late (never settled in `PENDING_LIMIT_MS`). */
    pending: {
        count: number;
        labels: string[];
        late: string[];
    };
    reduced: boolean;
    hygiene: {
        view: string;
        phase: string;
        keys: string[];
    }[];
    handoffs: {
        id: string;
        at: string;
        dur: number;
    }[];
    views: {
        id: string;
        scene: string;
        beat: number;
        drives: string[];
        p: number[];
        box: {
            x: number;
            y: number;
            w: number;
            h: number;
        } | null;
        mode: string;
        cost: "heavy" | "light";
        lights: {
            x: number;
            y: number;
            beats?: string[];
        }[];
        drawn: boolean;
        finish: string;
        grade: unknown;
        sheet: {
            scene: string;
            beats: {
                id: string;
                cues: {
                    id: string;
                    src?: unknown;
                }[];
            }[];
        };
    }[];
    players: {
        scene: string;
        beats: {
            id: string;
            cues: {
                id: string;
                src?: unknown;
            }[];
        }[];
    }[];
    scheduler: {
        maxHeavy: number;
        holds: {
            when: ({
                flag: string;
                is: boolean;
            } | {
                participant: string;
                state: "on" | "off";
            })[];
            hold: string[];
        }[];
        flags: Record<string, boolean>;
        participants: {
            id: string;
            cost: "heavy" | "light";
            kind: "view" | "actor";
            on: boolean;
        }[];
        decisions: {
            id: string;
            mode: "update" | "hold" | "park";
        }[];
        /** The views whose scene update the stage really called in the last frame. */
        ran: string[];
    };
};
export declare const readState: (h: PageHandle) => Promise<GateState>;
/**
 * Waits until the work the page registered while it loads is done (`Stage.pending`), or, with `id`, until that view is listed. The stage exists before
 * a page's models do: a check that lists the views or hand-offs before then finds none, and would answer `n/a` for a page that has them.
 */
export declare function loaded(h: PageHandle, id?: string, limitMs?: number): Promise<void>;
/** The page's state once it has loaded: what a check that lists views, hand-offs or sheets reads. */
export declare function readLoaded(h: PageHandle): Promise<GateState>;
/**
 * True when view `id` was exercised in state `s`: it left its start state (a beat past 0 or a cue with progress) or its scene ran in the last frame.
 * A view that is only listed (mounted at load, held until a click) is not exercised, so a check that compared it compared nothing of it.
 */
export declare function exercised(s: GateState, id: string): boolean;
/** Waits for `n` stage frames (with the bound of `waitFrames`). */
export declare const frames: typeof waitFrames;
/**
 * Scrolls view `id` to the middle of the window and waits for three frames, so the stage has the view drawn and its target current. Throws when the
 * view is not drawn after that (the check cannot read what was never rendered).
 */
export declare function showView(h: PageHandle, id: string): Promise<void>;
/**
 * Scrolls the page to `y` at once, as a seek replays a scroll (stage.ts, behavior "instant"). A plain `scrollTo(0, y)` follows the page's
 * `scroll-behavior: smooth` (a page's html may set it): the scroll then animates on the wall clock through every place between, and a section on
 * the way that starts something when it is in view (a heavy scroll-driven section) does so in one fresh page and not in the next.
 */
export declare const scrollAt: (h: PageHandle, y: number) => Promise<void>;
/**
 * Scrolls the page to each scroll position `log` holds, in order, so the views and flag listeners a page mounts only when their section is reached
 * exist before a seek or a feed (a seek replays a scroll synchronously, and a page that mounts on reach answers later). At each stop it waits three
 * frames at a time until the list of views is the same twice running, then three more for the listeners. It ends at the log's last scroll
 * position: what a page decides from where it is scrolled (an actor turned on by an IntersectionObserver) answers only between frames, so it stays
 * as it is through a synchronous seek, and it should be what the viewer saw at the end of the log, not the top of the page. A log with no scroll
 * changes nothing. Each scroll lands at once (`scrollAt`), as a seek's does.
 */
export declare function reach(h: PageHandle, log: readonly InputEvent[]): Promise<void>;
/**
 * A view a log reaches or opens: its state when it was first listed, and how many of the log's input moments (`inputMoments`) had been fed then
 * (0: before the first). `active`: how many had been fed when it was first exercised (`exercised`), or null when it never was while the log
 * played. A view built at load and held until an input opens it (a tour floor) is listed at 0 but active only after that input.
 */
export type Opened = {
    view: GateState["views"][number];
    fed: number;
    active: number | null;
};
/**
 * The log's events other than scrolls and stalls, in time order, grouped by time: the viewer's input moments. Events at one time are one moment
 * (an open that also clears another value), so they are fed together. The scrolls are `reach`'s; a stall ("gap") measured the recorded run's
 * frames, and the live page logs its own.
 */
export declare function inputMoments(log: readonly InputEvent[]): {
    t: number;
    events: InputEvent[];
}[];
/**
 * Plays `log` into the live page at the log's own pace: `reach` (its scrolls), then each input moment (`inputMoments`) fed through the `feed` hook
 * when the page clock reaches the moment's logged time, as the viewer gave it. After each moment the page runs on until the next one's time, or,
 * after the last, until its list of views settles; then `after(fed)` runs (true stops the play). `upto` stops after that many moments, with the page
 * run on to the next moment's time: the page as the viewer had it just before their next input. Returns each view listed along the way, first seen,
 * with the moment it was first exercised (`Opened`). `stop` ends the play early once it answers true for what has been seen.
 *
 * The live counterpart of `loadLog` plus a seek: a seek halts the live loop for good, so a check that scrolls or samples live frames plays the log this way.
 * It turns the stage's `hold` hook on first: while work is pending (`Stage.pending`: a floor built after its open, a lazy section), the page
 * clock holds, so the work lands at the logged moment of the input that started it, as in a seek, and the log's gaps play with it done.
 */
export declare function playLog(h: PageHandle, log: readonly InputEvent[], opts?: {
    upto?: number;
    after?: (fed: number) => Promise<boolean | void>;
    stop?: (seen: ReadonlyMap<string, Opened>) => boolean;
}): Promise<Map<string, Opened>>;
/** Makes what `log` needs (`reach`), then loads it with the `input(events)` hook, so the next `seek(ms)` replays it. No log, nothing done. */
export declare function loadLog(h: PageHandle, log: readonly InputEvent[] | null): Promise<void>;
/** The largest difference between two reads of a view target, and the pixel it is at (in `readTarget` order). Runs in the page, so the two arrays never cross to the gate. */
export type Diff = {
    max: number;
    x: number;
    y: number;
    w: number;
    h: number;
};
/**
 * Makes the window as tall as the page, so every view is in it at scroll 0. A seek scrolls to the top, and a view below the window is held there
 * (its target stale), so a check that reads targets after a seek needs this. Waits three frames.
 */
export declare function tallWindow(h: PageHandle): Promise<void>;
