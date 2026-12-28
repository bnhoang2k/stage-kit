import type { Sampler } from "../probe/sampler.js";
import type { InputEvent } from "./input-log.js";
import type { LensTime } from "./gpu-timer.js";

/** What motion-kit's `window.__state()` returns (REFERENCE.md "The objects a page reports"). */
export type SeekState = {
  values: Record<string, number>;
  events: Record<string, number>;
  units: Record<string, string>;
  objects: Record<string, { box: [number, number, number, number]; moves: string[] }>;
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
  /** Turns the graphics card's timer for the lenses on or off. False when the browser has none, or draws in software. */
  lensTiming(on: boolean): boolean;
  /** Each lens draw's time on the graphics card, with its view, since the timing went on or the last call. */
  lensTimes(): Promise<LensTime[]>;
  /** The view's target as last drawn, before the finishing pass, or null while it has none. */
  target(id: string): { w: number; h: number; float: boolean; data: Float32Array } | null;
};

export type HookFlags = { stageTest: boolean; seek: boolean };

/**
 * The flags a page's query string turns on. `?headless` and `?seek` switch parking, warm-up and the resolution governor off, so a
 * test sees a frame that depends on nothing but the clock. `?live-sched` (with `?stage-test`) turns the three back on, for the tests
 * of those three.
 */
export function readFlags(search: string): HookFlags & { headless: boolean; liveSched: boolean } {
  const q = new URLSearchParams(search);
  return { stageTest: q.has("stage-test"), seek: q.has("seek"), headless: q.has("headless"), liveSched: q.has("live-sched") };
}

/** What `window.__stage` holds under `?stage-test`. The gate types its page code with it (`src/checks/page-driver.ts`). */
export type StageHooks = ReturnType<typeof stageHooks>;

const stageHooks = (host: HookHost) => ({
  probe: host.probe,
  /** Resolves once the seek has drawn: at once when no work is pending, later when it held at the pending barrier. */
  seek: (ms: number) => host.seek(ms),
  /**
   * Forward only: goes on from the last seek or step and draws once at `ms`, so a film of N frames costs N short runs, not N replays from 0.
   * The frame equals the one `seek(ms)` draws. A time behind the page rejects; after anything that is not a seek (a still, a fed event) or
   * a step that was not a whole 1/60 s one, it replays from 0 as `seek` does.
   */
  stepTo: (ms: number) => host.stepTo(ms),
  /** The renderer's program count now. It only grows: a recorder reads it to see which frames compile a shader. */
  programs: () => host.programs(),
  /** The film's state now: "video", "live", "video-final" or "off". A test, seek or headless page runs no film, so it reads "off". */
  film: () => host.film(),
  seekScene: (sceneId: string, beat: number, t: number) => host.seekScene(sceneId, beat, t),
  /** Holds hand-off `id` at progress `p` (a reverse run at its own progress `p`), or with null lets it go on. */
  handoff: (id: string, p: number | null, reverse = false) => host.handoff(id, p, reverse),
  /** Loads an input log. The next `seek(ms)` replays it. */
  input: (events: InputEvent[]) => host.input(events),
  /** Plays events into the live page now, as the viewer would have: a pointer event to its view, a navigation to its clock. The probe walk uses it. */
  feed: (events: InputEvent[]) => host.feed(events),
  /** On: the live loop holds the page clock while work is pending (Stage.pending), so a fed log meets the work at its logged moment. The gate's `playLog` turns it on. */
  hold: (on: boolean) => host.hold(on),
  /** The events recorded so far (or loaded), a copy. */
  log: () => [...host.log()],
  state: () => host.state(),
  /** The count of live frames the stage has run. Cheap: a recorder reads it every frame. */
  frames: () => host.frames(),
  /** The id of the view whose scene call is running now, or null. The gate's `no-screen-writes` asks it at every draw call. */
  inScene: () => host.inScene(),
  /** The placeholder element of view `id`. The gate's `swim` compares its box with the drawn one. */
  element: (id: string) => host.element(id),
  /**
   * Halts the live loop, holds hand-off `id` at progress `p` (reverse: a reverse run at its own progress `p`; `solo` 0 or 1: that side copied
   * through, not the hand-off's render) and draws one frame with the grain seeded from the run's progress. The gate's `endpoint-identity` and
   * `reverse-mirror` read the view's target after it, and `record --handoff` photographs it.
   */
  handoffStill: (id: string, p: number, reverse = false, solo: 0 | 1 | null = null) => host.handoffStill(id, p, reverse, solo),
  /** The view's target before the finishing pass: `{ w, h, float, data }`, RGBA per pixel from the bottom row up. The gate's `hdr-headroom`, `scrub-symmetry` and `reduced-collapse` read it. */
  target: (id: string) => host.target(id),
  /** On: each draw of a lens (`createLens`) is timed on the graphics card. False when the browser has no timer for it, or draws in software. Off throws away times not read. */
  lensTiming: (on: boolean) => host.lensTiming(on),
  /**
   * Each lens draw's time on the graphics card as `{ view, ms }`, `view` the one whose lens it was, in the order they were drawn, since the timing
   * went on or the last call. It waits for the card. A lens drawn inside another lens's `join` has no time of its own: the outer one's holds it.
   * While the timing is on the card finishes its other work before and after each lens, so a time holds the lens alone, and the page runs slower.
   * A draw whose time the driver marks as wrong, one that threw and one lost with the context are left out.
   */
  lensTimes: () => host.lensTimes(),
  /** The elements the stage writes to through page bindings. The gate's `page-seek` reads their computed style; every other element's CSS is the page's own. */
  bound: () => host.bound(),
  /** The bound elements whose CSS runs on the page clock. Seek-twice reads their animations after a seek and fails one that still runs on its own clock. */
  clocked: () => host.clocked(),
});

/**
 * Puts the test hooks on `win`. Under `?stage-test`: `__stage`. Under `?seek`: `__seek` and `__state`, motion-kit's
 * fixed-clock contract (`window.__seek(ms)` is `seek(ms)` with an empty log). Returns the function that takes them off.
 */
export function installHooks(host: HookHost, flags: HookFlags, win: Window): () => void {
  const w = win as unknown as Record<string, unknown>;
  const put: string[] = [];
  const set = (name: string, value: unknown): void => {
    w[name] = value;
    put.push(name);
  };
  if (flags.stageTest) {
    set("__stage", stageHooks(host));
  }
  if (flags.seek) {
    set("__seek", (ms: number) => host.seek(ms, []));
    set("__state", () => host.seekState());
  }
  return () => {
    for (const name of put) delete w[name];
  };
}
