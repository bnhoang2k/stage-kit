import type { InputEvent } from "../stage/input-log.js";
import type { LensReport } from "../lens/types.js";
import type { OpenOpts, PageHandle } from "./harness.js";
import type { Heard } from "./heard.js";
import type { Pictures } from "./pictures.js";
/** The names of the checks: the ones a run makes by itself, in the order it makes them (`CHECKS`), then the ones it makes only when they are named. */
export type CheckName = "no-screen-writes" | "renderer-hygiene" | "occluded" | "swim" | "endpoint-identity" | "reverse-mirror" | "seek-twice" | "page-seek" | "scrub-symmetry" | "hdr-headroom" | "lens-focus" | "first-frame-spike" | "stock-drift" | "reduced-collapse" | "scheduler" | "own-loop" | "cue-source" | "rest" | "film-seam" | "film-freeze" | "film-handback" | "film-stale" | "lens-speed";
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
/** What a check may ask of a page it opens. */
export type OpenHow = Pick<OpenOpts, "reducedMotion" | "wait">;
export type GateCtx = {
    /** Opens the page under test with the gate's flags (`?stage-test&headless`), the gate's init scripts and `extra` query text. */
    open(extra?: string, how?: OpenHow): Promise<PageHandle>;
    /** The page's state once it has loaded, before any scroll or input: read once, when the gate first opens the page. */
    atLoad(): Promise<GateState>;
    /**
     * Every view and hand-off the page shows, with how to reach each. Without a log they are the ones the gate's walk met, from the top of the page to
     * its bottom (`WalkStop`). With `--log`, they are the ones the log reaches or opens (`playLog` on a page of its own); with `--views` too, the play
     * stops once every named view has been exercised. Read once in a run, however many checks ask.
     */
    listed(): Promise<Listed>;
    /**
     * The points a live check plays the log to: `[null]` without a log (the page as it loads); with one, each count of fed input moments at which a
     * wanted view is first exercised (`ListedView.active`, or `fed` for a view never exercised while the log played), and the end of the log.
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
    /** What broke on the run's pages. `lens-speed`, which opens its page past the gate (`openPage`), hands it on; the film checks do not: they
     * judge the film alone, and break it on purpose. */
    heard: Heard;
    /** Every picture the run read. A check that reads one notes it here: the gate judges what is no number, and what is empty, for the whole run. */
    pictures: Pictures;
    /** The page file under test, as an absolute path. The film checks read the `film/` folder beside it. */
    pageFile: string;
    /** The moment `--seek-ms` names, in milliseconds, or null: the seek checks then go to each beat's midpoint and end, read from the page's cue sheets. */
    seekMs: number | null;
    /** The views the per-view checks look at (`--views`), or null for every view. */
    views: string[] | null;
    /** True when view `id` is one the run looks at. */
    wants(id: string): boolean;
    /** True when check `name` is part of this run: work that two checks share does what each needs only when it is asked. */
    asks(name: CheckName): boolean;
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
 * One stop of the gate's walk: the page scrolled from top to bottom, half a window at a time, three stage frames at each, then each hand-off held at the
 * quarter points of its progress. A run walks the page once and every check that watches it reads the same stops, so a watcher gets no handle to the
 * page, only its state and a read.
 */
export type WalkStop = {
    /** Which page of the walk this is. Without a log there is one, 0. With `--log` each of `stops()` has a fresh page, whose own counters start again. */
    page: number;
    /** The stage's state at the stop. */
    state: GateState;
    /** Runs `fn` in the page and returns its answer. A read: it leaves the page as it was, for the next check looks at the same one. */
    read<A, T>(fn: (arg: A) => T, arg: A): Promise<T>;
};
/** A check's part in the walk: it looks at each stop, then says what it found. A throw in `visit` ends this check's part and no other's. */
export type Watch<F> = {
    visit(stop: WalkStop): void | Promise<void>;
    found(): F;
};
/** How a check works: on pages of its own (`run`), or as a watcher of the gate's one walk (`watch`). */
type Work<F> = {
    run(ctx: GateCtx): Promise<F>;
} | {
    watch(ctx: GateCtx): Watch<F>;
};
/**
 * A check. `subject` says what it tests one by one: the page's views, its hand-offs, or nothing smaller than the page. A view or hand-off check must
 * say which subjects it tested, so the compiler stops one that forgets. `lists`: it asks for `GateCtx.listed`, so the gate makes its walk on the first
 * page it opens.
 */
export type Check = {
    name: CheckName;
    lists?: true;
} & (({
    subject: "view" | "handoff";
} & Work<SubjectFinding>) | ({
    subject: "page";
} & Work<Finding>));
/** `find` for one run, worked out once however many of its checks ask: the checks of a run get the same context. */
export declare function oncePerRun<T>(find: (ctx: GateCtx) => Promise<T>): (ctx: GateCtx) => Promise<T>;
/** src: the gate's own bound for a page to show its stage (`waitForStage`): 15 s. Every frame wait uses the same bound. */
export declare const FRAME_WAIT_MS = 15000;
/** Thrown when the stage draws no frame within `FRAME_WAIT_MS`. `where`, when given, says which page and phase stalled and what it had then. */
export declare class NoFrameError extends Error {
    constructor(where?: string);
}
/**
 * Waits for `n` new stage frames (`FrameLook.fresh`: a sleeping stage counts each browser frame, since nothing changes there). It asks the loop through the original `requestAnimationFrame`, so no
 * gate wrapper sees it. It throws `NoFrameError` when the clock has not moved for `FRAME_WAIT_MS` with no work pending (`Stage.pending`: a
 * clock held by the pending barrier is not stalled).
 */
export declare function waitFrames(h: PageHandle, n: number): Promise<void>;
/** The shape of `window.__stage.state()` that the checks read. */
export type GateState = {
    t: number;
    /** The loop sleeps: the last frame found the page quiet. Reading the state still moves `t` on to the wall clock. */
    asleep: boolean;
    /** The pending barrier (`Stage.pending`): works not settled now, and works dropped as late (never settled in `PENDING_LIMIT_MS`). */
    pending: {
        count: number;
        labels: string[];
        late: string[];
    };
    reduced: boolean;
    /** What the device can draw into: `float` false means 8-bit targets only. */
    caps: {
        float: boolean;
    };
    hygiene: {
        view: string;
        phase: string;
        keys: string[];
    }[];
    handoffs: {
        id: string;
        at: string;
        dur: number;
        active: boolean;
    }[];
    views: {
        id: string;
        scene: string;
        beat: number;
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
        /** The view's box is in the drawn band and not hidden. It says nothing of whether its scene ran. */
        drawn: boolean;
        /** What the view draws into. Null before its first frame. */
        target: {
            h: number;
        } | null;
        /** The opacity, radius and clip the last frame drew the view with, multiplied and crossed up the tree. Null before its first frame. */
        cut: {
            opacity: number;
            radius: number;
            clip: {
                x: number;
                y: number;
                w: number;
                h: number;
            } | null;
        } | null;
        /** What each lens of the view's last drawn picture reported: empty with no lens. */
        lens: LensReport[];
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
/** Thrown when the page has loaded and made no stage. */
export declare class NoStageError extends Error {
    constructor();
}
/** Waits until the page has made its stage: 15 s from its load on. A page opened before it had loaded gets `LOAD_WAIT_MS` for that first. */
export declare function waitForStage(h: PageHandle): Promise<void>;
/**
 * Waits until the page has loaded and the work it registered is done (`Stage.pending`), or until `enough` holds of its state. The stage exists before
 * a page's models do: a check that lists the views or hand-offs before then finds none, and would answer `n/a` for a page that has them.
 */
export declare function loaded(h: PageHandle, { enough, limitMs }?: {
    enough?: (s: GateState) => boolean;
    limitMs?: number;
}): Promise<void>;
/**
 * True when view `id` was exercised in state `s`: it left its start state (a beat past 0 or a cue with progress) or its scene ran in the last frame.
 * A view that is only listed (mounted at load, held until a click) is not exercised, so a check that compared it compared nothing of it.
 */
export declare function exercised(s: GateState, id: string): boolean;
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
 * Where a view or hand-off was first listed. `y`: the scroll position of the walk's stop, or null when the page has it at load (or with a log).
 * `fed`: how many of the log's input moments (`inputMoments`) had been fed then (0: before the first, or no log).
 */
export type Place = {
    y: number | null;
    fed: number;
};
/**
 * A view the run found: its state when it was first listed, and where. `active`: how many input moments had been fed when it was first exercised
 * (`exercised`), or null when it never was while the log played. A view built at load and held until an input opens it (a tour floor) is listed at
 * 0 but active only after that input. `lens`: some later read of the page found a lens at work in the view (`createLens`).
 */
export type ListedView = Place & {
    view: GateState["views"][number];
    active: number | null;
    lens: boolean;
};
/** A hand-off the run found, the view `at` that shows it, and where it was first listed. */
export type ListedHandoff = Place & {
    id: string;
    at: string;
};
/** What the page shows (`GateCtx.listed`), in the order it was first seen. */
export type Listed = {
    views: ListedView[];
    handoffs: ListedHandoff[];
};
/** Adds to `into` what state `s` lists and `into` does not have yet, found at `place`. */
export declare function note(into: Listed, s: Pick<GateState, "views" | "handoffs">, place: Place): void;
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
 * run on to the next moment's time: the page as the viewer had it just before their next input. Returns each view and hand-off listed along the way,
 * first seen, a view with the moment it was first exercised. `stop` ends the play early once it answers true for what has been seen.
 *
 * The live counterpart of `loadLog` plus a seek: a seek halts the live loop for good, so a check that scrolls or samples live frames plays the log this way.
 * It turns the stage's `hold` hook on first: while work is pending (`Stage.pending`: a floor built after its open, a lazy section), the page
 * clock holds, so the work lands at the logged moment of the input that started it, as in a seek, and the log's gaps play with it done.
 */
export declare function playLog(h: PageHandle, log: readonly InputEvent[], opts?: {
    upto?: number;
    after?: (fed: number) => Promise<boolean | void>;
    stop?: (seen: Listed) => boolean;
}): Promise<Listed>;
/**
 * Scrolls page `h` from its top to its bottom, or to `to`, half a window at a time, so every point of it is in the window at some stop, and calls
 * `visit` at each with three stage frames drawn. A section that a stop mounts may load first (`Stage.pending`): the walk waits for it there, once
 * for a work that never ends. The bottom is read again at each stop, so what a page adds as it is scrolled is walked too.
 */
export declare function walkDown(h: PageHandle, visit: (y: number) => Promise<void>, to?: number): Promise<void>;
/** Makes what `log` needs (`reach`), then loads it with the `input(events)` hook, so the next `seek(ms)` replays it. No log, nothing done. */
export declare function loadLog(h: PageHandle, log: readonly InputEvent[] | null): Promise<void>;
/** `255 * d` in a failure line: how far apart two pictures are, or that one of them holds no number there. */
export declare const apart: (d: number) => string;
/** The largest difference between two reads of a view target, and the pixel it is at (in `readTarget` order). Found in the page, so the two arrays never cross to the gate. */
export type Diff = {
    max: number;
    x: number;
    y: number;
};
export {};
