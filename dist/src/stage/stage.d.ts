import * as THREE from "three";
import type { BeatClock } from "../clock/beat-clock.js";
import type { CueSheet } from "../types.js";
import type { Admission, HandoffDef, HandoffRun, Side, FadeEdges, Hold, Participant, SceneDef, Stock } from "../types.js";
import type { Scheduler } from "./scheduler.js";
import type { InputEvent } from "./input-log.js";
import type { FilmHandle, FilmOpts } from "./film-run.js";
import type { GuestMake } from "../guests/paint-host.js";
/** A page player: a beat clock with no view, such as the film. The stage steps it each frame; bindings read it by the sheet's scene id. */
export type PlayerHandle = {
    readonly clock: BeatClock;
    dispose(): void;
};
/**
 * What a page player hears from the stage. `step(dt)`: right after the stage steps the player's clock (seconds; each live frame and each
 * fixed step of a seek, never while a hold names it or the tab is hidden), inside the frame's `commit`. `reset()`: when a seek resets the
 * page, inside `commit`, after the player's clock went back to its start. Page code that keeps its own time on the player (a film whose
 * runs are generators) sums the steps, so a live play and a seek reach the same time by the same steps.
 * `gapMs`: the wall time (ms) the page clock's MAX_DT cap cut off this live frame, 0 when it was not cut. A held frame (the `hold` test hook),
 * the first frame after a hidden tab or a lost context, and every seek step give 0, except the step a seek feeds a logged gap before (the
 * "gap" input, logged under ?stage-test), which gives that gap. A player that runs on through a stall adds it to its time; one that keeps
 * page time (the film) ignores it.
 * `rest()`: asked when the stage would sleep (every view and clock is at rest). A player with a `step` hook keeps the stage awake unless `rest()`
 * answers true: true says the steps the player would hear now change nothing the page shows (its own time drives nothing while the page rests).
 * The stage asks it only after a live frame, never during a seek.
 */
export type PlayerHooks = {
    step?(dt: number, gapMs: number): void;
    reset?(): void;
    rest?(): boolean;
};
/**
 * The entry transition a view declares: the hand-off `def` that will bring the view's scene in from `from`. Warm-up draws it at p 0.2, 0.5
 * and 0.8 so its programs are compiled before the real run. Warm-up never calls the `from` scene (it may be live in another view or
 * another run): a cleared scratch target stands in for its picture.
 */
export type Arriving = {
    def: HandoffDef;
    from: Side;
};
/** `clock` is the view's beat clock. Under `?stage-test` its `advance`, `back` and `input` go into the input log. */
export type ViewHandle = {
    readonly id: string;
    readonly clock: BeatClock;
    dispose(): void;
};
export type ActorHandle = {
    setOn(on: boolean): void;
    readonly allowed: boolean;
    dispose(): void;
};
export type Stage = {
    view(el: HTMLElement, def: SceneDef, opts?: {
        edges?: FadeEdges;
        arriving?: Arriving;
    }): ViewHandle;
    actor(p: Omit<Participant, "kind">): ActorHandle;
    /** Runs a hand-off from `from` to `to` in view `at`. While it runs, its output is the view's picture. */
    handoff(at: ViewHandle, from: Side, to: Side, def: HandoffDef): HandoffRun;
    /**
     * Adds a guest (paint-kit) to a view. It draws with raw WebGL2 into its own layer inside the view's guarded span, after the scene's
     * render, once per render of the view (a scene that returns `same` keeps the guest's last picture). The stage calls `make` with the
     * host at the guest's first draw, composites the layer over the scene, and calls `renderer.resetState()` after every draw, so
     * the guest's GL state never reaches three.js. The guest is not drawn during warm-up or while a hand-off owns the view.
     */
    guest(at: ViewHandle, make: GuestMake, opts: {
        model: Float32Array;
    }): {
        dispose(): void;
    };
    /**
     * Sets a scheduler flag (a hold rule's input). Under `?stage-test` a flag set from outside the stage's frame and its flag listeners goes into the
     * input log as a `flag` event, so a seek sets it again in time order with the other events (the stage's own `reduced` is never logged). A
     * section that opens on a click sets its open flag here and does the open's work in `onFlag`, so a replay opens it too. While a seek replays the
     * page, and once it has halted it, such a set is ignored: the seek's replay alone says what the page shows.
     */
    setFlag(name: string, v: boolean): void;
    /**
     * Calls `fn(v, at)` each time flag `name` changes: when the page sets it, when a seek replays a logged `flag` event, and when a seek puts it back
     * to the value it had before it was first set. `at` is the page time (s) the set is logged at: the page clock's time for a page's set, the
     * logged event's own time for a replayed one, so a listener sees the same time live and replayed. A set that is not logged passes none: a
     * seek's put-back, and a derived set (inside a frame or a flag or value listener), whose replay runs at the fed step's start, not at live
     * play's time. Navigation and flags set inside `fn` are not logged: the replay makes them again. Returns the function that removes the listener.
     */
    onFlag(name: string, fn: (v: boolean, at?: number) => void): () => void;
    /**
     * The loss signal: calls `fn(true)` when the stage's WebGL context is lost (the stage stops stepping) and `fn(false)` when it is restored (it
     * steps and draws again). Page code that leans on the stage's frames (a film whose desk is a view) decides what a viewer sees while it is lost;
     * a context may never come back. Returns the remover.
     */
    onContext(fn: (lost: boolean) => void): () => void;
    /**
     * Sets the named string value `name` (an application id, say) and calls its listeners when it changed. Logged under ?stage-test like a flag,
     * by the same rule (only from outside a frame or a listener), so a seek sets it again; a seek first puts it back to its value before the first set.
     * Ignored, as a flag, when set from outside a frame or a listener while a seek replays the page or after it halted it.
     */
    setValue(name: string, value: string): void;
    /** The named value now, or `undefined` before any set. */
    value(name: string): string | undefined;
    /** Calls `fn` each time value `name` changes, live and when a seek replays or resets it; their navigation and flags are not logged. Returns the remover. */
    onValue(name: string, fn: (value: string | undefined) => void): () => void;
    /**
     * Frame step 2: each frame, writes the eased value of cue `cueId` of `owner` (a view's scene id or a player's sheet scene id) with
     * `write(el, v)`. The write lands before any box is read. Returns the function that removes the binding.
     */
    bind(el: Element, owner: string, cueId: string, write: (el: Element, v: number) => void): () => void;
    /** Binds every web animation under `root` to a cue: each frame they are paused and set to the cue's value times their length. Author them with linear timing. */
    bindAnimations(root: Element, owner: string, cueId: string): () => void;
    /**
     * The elements the stage writes to now (every `bind` and `bindAnimations` element). Their CSS is the stage's: the page clock's, or a cue's.
     * Page code that puts the rest of the document's CSS on a clock leaves these alone (a page time that clocks the whole document).
     */
    bound(): Element[];
    /** A page player with no view. Its id is `sheet.scene`. `hooks` hear its steps and a seek's reset (`PlayerHooks`). */
    player(sheet: CueSheet, hooks?: PlayerHooks): PlayerHandle;
    /**
     * Replays the page to `ms` with `log` (default: the events recorded or loaded through the test hooks), then draws once. It halts the live
     * loop for good. Scenes with live state need `SceneInstance.reset` for the result to be a pure function of `ms` and the log.
     */
    seek(ms: number, log?: readonly InputEvent[]): Promise<void>;
    /**
     * Registers async work a replay must not outrun: work that changes the stage off the page clock (an engine import and build, a lazily
     * mounted section, an async warm-up). While it is pending, a seek, or a log the gate feeds, holds the page clock at the moment it reached
     * until the work settles, so the work lands at the same page-clock moment in every replay. Live play never waits. An async scene
     * `create` is registered by the stage itself. `label` names the work in `state().pending`. Work a replay has held
     * `PENDING_LIMIT_FRAMES` frames for (60 s at 60 Hz) is dropped from the barrier and listed in `state().pending.late`.
     */
    pending(work: PromiseLike<unknown>, label?: string): void;
    /**
     * A film view's video fallback. Call it early, before the page waits for its models, with the view's placeholder `el`: a `<video>` of the
     * film, recorded from the take (`stage-kit film`), plays inside `el` at once, and the view made on `el` takes over from it when its scene
     * is loaded and every program on the sidecar's warm list is compiled. If live falls behind (`createFrameWatch`) the video takes back, once,
     * and plays to the end. The page clock follows the video while it shows. The film is off, and the page plays live as it does without
     * `film`, when the sidecar is missing or stale (its `code` is not `opts.code`), the video does not load or play, the page runs under
     * `?headless`, `?seek` or `?stage-test`, or reduced motion is on; one console message says which. With no WebGL2 and `StageOptions.filmFallback` the video plays the
     * whole film (without the option `createStage` throws there). Warm-up starts once the video shows. A stage runs one film, and the view's hand-off run (if it has one) needs a hand-off id no other view's run shares.
     */
    film(el: HTMLElement, opts: FilmOpts): FilmHandle;
    /** Puts one view at beat `beat`, `t` seconds in, and draws once. It halts the live loop. The page clock and the other views stay as they are. */
    seekScene(id: string, beat: number, t: number): void;
    /**
     * Resolves once `id` is a view whose scene is made (its `create` settled, sync or async) or a page player. A view or player that registers
     * later, after its page code's own async work, resolves it then. A story waits on it before it seeks (`withStage`). It never rejects: a view
     * whose create fails, or a stage disposed first, leaves it pending.
     */
    ready(id: string): Promise<void>;
    /** Reduced motion, live: `prefers-reduced-motion: reduce` or `<html data-motion="reduced">`. */
    readonly reduced: boolean;
    /**
     * True while a seek replays the page: from its reset to its draw, through every hold at the pending barrier, and during `seekScene` and a
     * hand-off still. Page code that starts motion from a browser signal (an IntersectionObserver, a timer, a scroll) ignores the signal then,
     * as the stage ignores its own scroll then: the replay makes again what the log holds, and a signal that fires mid-replay is not one live
     * play had at that moment.
     */
    readonly replaying: boolean;
    /**
     * The page clock's time, seconds: where live play's last frame or a seek's last step left it (inside a frame's step, that step's end). A
     * logged input carries this time. Page code that starts its own time from an input reads it to start on the step a seek feeds the input
     * before (`seekPlan`), so live play and a seek start it at the same page time.
     */
    now(): number;
    readonly renderer: THREE.WebGLRenderer;
    dispose(): void;
};
/** `headless: true` and the query flags `?headless` and `?seek` keep the drawing buffer. */
export type StageOptions = {
    stock?: Stock;
    headless?: boolean;
    /** The smallest render scale the resolution governor may step down to (`createGovernor`). Default: all its scales, down to 0.58. */
    minScale?: number;
    /**
     * The smallest render scale a frame where a view moves may draw at (`createMoveGovernor`), in (0, 1]. A view moves on a frame its scene
     * answered neither `same` nor `rest`, and while a hand-off runs. The move governor steps the scale down when move frames miss their beat and
     * back up between moves; the first frame after a move draws at the still scale again, so a still picture never changes. Left out (or 1),
     * every frame draws at the still scale, as before. Only for scenes that answer `same` or `rest` when nothing settles: a scene that never
     * does would draw every frame at the move scale.
     */
    moveScale?: number;
    /**
     * three.js's check of each graphics program on its first draw (`renderer.debug.checkShaderErrors`). The check asks the driver for the program's
     * and its shaders' logs, which waits for the program to finish linking: on ANGLE over Metal about 100 ms the first time a close-up drew a new
     * set of programs, one frozen frame. false skips it (a broken shader then draws nothing instead of logging its error). Default true; under
     * `?headless`, `?seek` and `?stage-test` it is always on, so a test still sees a shader's error.
     */
    checkShaderErrors?: boolean;
    maxHeavy?: number;
    holds?: Hold[];
    admissions?: Admission[];
    /** A scheduler built before the stage, for a page that makes its own first. The stage calls it as given, and `maxHeavy`, `holds` and `admissions` are then ignored. */
    scheduler?: Scheduler;
    /**
     * CSS px the canvas draws above and below the window. Between frames the browser's own scroll carries
     * the canvas with the page, and the margin is what a scroll between two frames brings into view. Solo mode ignores it (its page cannot scroll).
     */
    margin?: number;
    /**
     * Runs one step of the stage: each live frame, and each step of a seek (its reset, each replayed event, each fixed step). Default: calls `step`.
     * The React adapter passes `flushSync`, so React content that follows a flag, a value or the clock commits inside the step it follows, and the
     * stage adopts its CSS motion in the step after, in live play and in a replay alike. A seek runs all its steps in one task, so without it React
     * would commit once, after the seek, and the motion it makes would start late.
     */
    commit?: (step: () => void) => void;
    /**
     * A film page (`Stage.film`) sets it. In a browser with no WebGL2 `createStage` then returns a stage that draws nothing and whose `film`
     * plays the whole video, instead of throwing. Without it `createStage` throws there, as it always did.
     */
    filmFallback?: boolean;
};
/**
 * One canvas behind the page that rides it, one renderer, one frame loop.
 * `view` binds a scene to a placeholder element; each frame the stage reads the placeholder's
 * cutout, renders the scene into its own target and composites it into the frame.
 */
export declare function createStage(opts?: StageOptions): Stage;
