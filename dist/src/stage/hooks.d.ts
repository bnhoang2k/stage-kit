import type { Sampler } from "../probe/sampler.js";
import type { InputEvent } from "./input-log.js";
/** What motion-kit's `window.__state()` returns (REFERENCE.md "The objects a page reports"). */
export type SeekState = {
    values: Record<string, number>;
    events: Record<string, number>;
    units: Record<string, string>;
    objects: Record<string, {
        box: [number, number, number, number];
        moves: string[];
    }>;
};
/** The part of the stage the hooks reach. The stage supplies it; this file touches no stage state itself. */
export type HookHost = {
    seek(ms: number, log?: readonly InputEvent[]): Promise<void>;
    /** A seek that goes on from where the last seek or step left the page, drawing once at `ms`. Rejects with a RangeError for a time behind it. */
    stepTo(ms: number): Promise<void>;
    /** The renderer's program count (`renderer.info.programs.length`). */
    programs(): number;
    /** The state of the page's film (`Stage.film`): "off" when it has none or it is off. */
    film(): string;
    seekScene(sceneId: string, beat: number, t: number): void;
    handoff(id: string, p: number | null, reverse: boolean): boolean;
    input(events: InputEvent[]): void;
    feed(events: InputEvent[]): void;
    /** The gate's log feed: while on, the live loop holds the page clock whenever work is pending (Stage.pending). */
    hold(on: boolean): void;
    state(): unknown;
    /** How many live frames the stage has run: the gate tells a frame it drew from one it slept through. */
    frames(): number;
    /** The events recorded or loaded now. */
    log(): readonly InputEvent[];
    probe: Sampler;
    seekState(): SeekState;
    /** The id of the view whose scene call is running now, or null between calls. */
    inScene(): string | null;
    /** The placeholder element of view `id`, or null. */
    element(id: string): Element | null;
    /** Draws one frame with hand-off `id` held at progress `p` (a reverse run at its own progress `p`), `solo` side copied through. False when none has that id. */
    handoffStill(id: string, p: number, reverse: boolean, solo: 0 | 1 | null): boolean;
    /** The elements a page binding writes to now. */
    bound(): Element[];
    /** The bound elements whose CSS transitions and animations run on the page clock (every bound one but the `bindAnimations` roots). */
    clocked(): Element[];
    /** The view's target as last drawn, before the finishing pass, or null while it has none. */
    target(id: string): {
        w: number;
        h: number;
        float: boolean;
        data: Float32Array;
    } | null;
};
export type HookFlags = {
    stageTest: boolean;
    seek: boolean;
};
/**
 * The flags a page's query string turns on. `?headless` and `?seek` switch parking, warm-up and the resolution governor off, so a
 * test sees a frame that depends on nothing but the clock. `?live-sched` (with `?stage-test`) turns the three back on, for the tests
 * of those three.
 */
export declare function readFlags(search: string): HookFlags & {
    headless: boolean;
    liveSched: boolean;
};
/**
 * Puts the test hooks on `win`. Under `?stage-test`: `__stage`. Under `?seek`: `__seek` and `__state`, motion-kit's
 * fixed-clock contract (`window.__seek(ms)` is `seek(ms)` with an empty log). Returns the function that takes them off.
 */
export declare function installHooks(host: HookHost, flags: HookFlags, win: Window): () => void;
