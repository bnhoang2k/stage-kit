import type { Box, FrameState, Grade, GradeInput, HandoffDef, HandoffRun, SceneInstance, Side, StageContext, Target } from "../types.js";
export declare const SPEED_UP = 3.5;
export declare const REVERSE_SCALE = 0.55;
/**
 * The clock of one hand-off run, with no GPU and no DOM. `u` is the progress through the run's own direction, 0 to 1.
 * A forward run has p = u. A reverse run has p = 1 - u, so it plays the same frames backward (mirrored).
 */
export type RunCore = {
    /** Hand-off progress: 0 is the first side, 1 the second. */
    readonly p: number;
    readonly dir: 1 | -1;
    readonly speed: number;
    readonly queued: number;
    /** False once the run has reached its end. A pinned run stays active, and so does one that waits for its view (`Handoffs.running` says which moves). */
    readonly active: boolean;
    press(): void;
    back(): void;
    /** Advances by `dt` seconds of the page clock. Returns true on the step that ends the run. */
    step(dt: number): boolean;
    /** Test hook: holds the run at `u` in `dir`, or (null) lets it go on from where it is. */
    pin(u: number | null, dir?: 1 | -1): void;
    /** Puts the run back as `createRunCore` made it: forward, at p 0, running, nothing queued, not pinned. A seek uses this. */
    reset(): void;
};
/** `deliver` runs once for a queued press when the run ends, and at once for a press while idle. */
export declare function createRunCore(dur: number, deliver: () => void): RunCore;
/** What a view offers a hand-off for one frame. `stale`: its target holds no picture (new, resized), or the stage asks for a new one. */
export type HandoffView = {
    target: Target;
    box: Box;
    stale: boolean;
};
/** The part of the stage a hand-off needs. The stage supplies it; this file touches no stage state itself. */
export type HandoffHost = {
    /** The view when it may run a hand-off this frame: ready, updating, with a target. Otherwise null and the run waits. */
    view(id: string): HandoffView | null;
    ctx(id: string): StageContext;
    /** One guarded span (see `guarded` in stage.ts), attributed to view `id`. */
    span<T>(id: string, phase: "create" | "update" | "render" | (() => "update" | "render"), main: Target | null, fn: () => T): T;
    /** The frame state of the view's beat clock. `grade` receives the grade calls of whoever holds this state. */
    /** `scene` is the side being stepped: `s.camera` reads its camera. Without it, the view's own scene. */
    frameState(id: string, dt: number, grade: (values: GradeInput) => void, scene?: SceneInstance): FrameState;
    /** Frees a side target the view owns. */
    free(id: string, target: Target): void;
    /** Sets the view's grade for the finishing pass. */
    setGrade(id: string, grade: Grade): void;
    /** One forward step on the view's beat clock. */
    advance(id: string): void;
    /** The view's own scene draws again from the next frame (a run was dropped). */
    redraw(id: string): void;
    /** The run draws the view's picture this frame: called once, before its first draw. */
    draws(id: string): void;
    /** Another view, or its run, steps `scene` too. Then an answer of `same` may speak of that other step, not of the picture view `id` holds. */
    shared(id: string, scene: SceneInstance): boolean;
    /**
     * What the picture view `id` shows said of itself this frame, as the scene's own `update` answer: `same` for a still or page side, the end side's
     * answer once the run has ended, and nothing while it runs. The stage keeps it where it keeps a view's own answer, so sleep, the grain, the
     * governor and the gate read one place.
     */
    answered(id: string, answer: {
        same?: boolean;
        rest?: boolean;
    } | null): void;
    /** The page clock, seconds. */
    now(): number;
};
/**
 * The view's grade during a run: every number lerped by p between the two sides' grades, so p = 0 is A's and p = 1 is B's exactly.
 * Known limit: `tone` is a name, not a number, so it switches at p = 0.5.
 */
export declare function blendGrade(a: Grade, b: Grade, p: number): Grade;
export type Handoffs = {
    /** Makes the view's run. A view has at most one: the old run is freed, and a side it shares with the new one keeps its target. */
    add(at: string, from: Side, to: Side, def: HandoffDef): HandoffRun;
    /** True while a run owns the view's picture. The stage then skips the view's own scene. */
    owns(at: string): boolean;
    /** The scene sides of the run of view `at`: none when it has no run. */
    scenes(at: string): SceneInstance[];
    /** Runs every run once. Call it after the per-view loop and before the composite. With `draw` false the scenes update and nothing is drawn. */
    frame(dt: number, reduced?: boolean, draw?: boolean): void;
    /** Puts every run back at its start (a seek): the clock, the side grades, and each side scene's own `reset`. A run keeps its sides and its view. */
    reset(): void;
    /** Test hook: pins the live run of the hand-off `id`, or lets it go on (null). Returns false when none has that id. */
    pin(id: string, u: number | null, reverse: boolean): boolean;
    /** Test hook: the run `id` draws side 0 (A) or 1 (B) copied through instead of its own render, or (null) its own again. Returns false when none has that id. */
    solo(id: string, side: 0 | 1 | null): boolean;
    /** Drops the run of a view that is gone. */
    drop(at: string): void;
    /** `active`: the run has not ended. `running`: it moves too (see `running` below): an active run that waits for its view does not. */
    state(): {
        id: string;
        at: string;
        p: number;
        dir: 1 | -1;
        queued: number;
        active: boolean;
        running: boolean;
        dur: number;
    }[];
    /** Where the run of view `at` stands, seconds (`p * dur`), or null when the view has none. Allocates nothing: a film reads it every live frame. */
    seconds(at: string): number | null;
    /**
     * True while a run moves: it has not ended, and its view let it go on in the last frame (a pinned run counts). The one word for "a hand-off is under
     * way": the sleep, the render scale, `s.slow` and the checks read it. A run that waits for its view moves nothing, so the page around it may rest.
     */
    running(): boolean;
    /** True when the run of view `at` drew the view's picture in the last frame, under way or ended. */
    stepped(at: string): boolean;
};
export declare function createHandoffs(host: HandoffHost): Handoffs;
