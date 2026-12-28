import * as THREE from "three";
import { createBeatClock } from "../clock/beat-clock.js";
import type { BeatClock } from "../clock/beat-clock.js";
import type { CueSheet } from "../types.js";
import { MAX_DT, STEP, createPageClock } from "../clock/page-clock.js";
import type {
  Admission,
  Box,
  HandoffDef,
  HandoffRun,
  Side,
  Cutout,
  Decision,
  FadeEdges,
  Finish,
  FrameState,
  Grade,
  GradeInput,
  Hold,
  Participant,
  SceneDef,
  SceneInstance,
  StageContext,
  StagePointer,
  Target,
} from "../types.js";
import { createCompositor } from "./composite.js";
import type { CompositeItem } from "./composite.js";
import { createBindings } from "./bind.js";
import { releasePointers, routePointer } from "./pointer.js";
import { isReduced, watchReduced } from "./reduced.js";
import { writeAnimations } from "./waapi.js";
import { createPageAnimations } from "./page-anims.js";
import { createFinish } from "../finish/finish.js";
import type { FinishDepth, FinishView } from "../finish/finish.js";
import { DEFAULT_GRADE, mergeGrade } from "../finish/stock.js";
import { readCutout } from "./cutout.js";
import { banRenderer, driftRenderer, guardRenderer, snapshotRenderer } from "./hygiene.js";
import { createScheduler } from "./scheduler.js";
import type { Scheduler } from "./scheduler.js";
import { enterSolo, readSolo } from "./solo.js";
import { kitFrame } from "../clock/raf.js";
import { QUIET_FRAMES, SCROLL_SETTLE, movingOver, watchWake } from "./idle.js";
import { createHandoffs } from "./handoff.js";
import { readTarget } from "./readback.js";
import { createGovernor } from "./governor.js";
import { createGpuTimer } from "./gpu-timer.js";
import { createSlowWatch } from "./slow.js";
import { freshFrameMemory, freshViewMemory } from "./frame-memory.js";
import type { ViewMemory } from "./frame-memory.js";
import { PARK_SCREENS, WARM_DT, isFar, isNear, isSoftware, warm } from "./warm.js";
import { createSampler } from "../probe/sampler.js";
import { installHooks, readFlags } from "./hooks.js";
import type { SeekState } from "./hooks.js";
import { createInputLog, logNavigation } from "./input-log.js";
import type { InputEvent } from "./input-log.js";
import type { LensReport } from "../lens/types.js";
import { createRandom, seedOf } from "./random.js";
import { fedAt, gridSteps, placeBeat, seek, seekEndScroll } from "./seek.js";
import type { SeekHost } from "./seek.js";
import { createPending } from "./pending.js";
import { createFilmRun } from "./film-run.js";
import type { FilmHandle, FilmOpts, FilmRun } from "./film-run.js";
import type { FilmState } from "./film.js";
import { createNoGlStage } from "./no-gl.js";
import { checkGrainDepth, detectCaps, gridFor, makeTarget, pixelRatioFor, sceneRatioFor, snappedSide, viewFormat } from "./targets.js";
import type { Grid, TargetCaps } from "./targets.js";
import { makeViewCamera, readCamera } from "./camera.js";
import type { ViewCamera } from "./camera.js";
import { createGuestLayer, paintHost } from "../guests/paint-host.js";
import type { GuestLayer, GuestMake, Painter, PaintHostShape } from "../guests/paint-host.js";

/** A page player: a beat clock with no view, such as the film. The stage steps it each frame; bindings read it by the sheet's scene id. */
export type PlayerHandle = { readonly clock: BeatClock; dispose(): void };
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
export type PlayerHooks = { step?(dt: number, gapMs: number): void; reset?(): void; rest?(): boolean };
/**
 * The entry transition a view declares: the hand-off `def` that will bring the view's scene in from `from`. Warm-up draws it at p 0.2, 0.5
 * and 0.8 so its programs are compiled before the real run. Warm-up never calls the `from` scene (it may be live in another view or
 * another run): a cleared scratch target stands in for its picture.
 */
export type Arriving = { def: HandoffDef; from: Side };
/** `clock` is the view's beat clock. Under `?stage-test` its `advance`, `back` and `input` go into the input log. */
export type ViewHandle = { readonly id: string; readonly clock: BeatClock; dispose(): void };
export type ActorHandle = { setOn(on: boolean): void; readonly allowed: boolean; dispose(): void };

export type Stage = {
  view(el: HTMLElement, def: SceneDef, opts?: { edges?: FadeEdges; arriving?: Arriving }): ViewHandle;
  actor(p: Omit<Participant, "kind">): ActorHandle;
  /** Runs a hand-off from `from` to `to` in view `at`. While it runs, its output is the view's picture. */
  handoff(at: ViewHandle, from: Side, to: Side, def: HandoffDef): HandoffRun;
  /**
   * Adds a guest (paint-kit) to a view. It draws with raw WebGL2 into its own layer inside the view's guarded span, after the scene's
   * render, once per render of the view (a scene that returns `same` keeps the guest's last picture). The stage calls `make` with the
   * host at the guest's first draw, composites the layer over the scene, and calls `renderer.resetState()` after every draw, so
   * the guest's GL state never reaches three.js. The guest is not drawn during warm-up or while a hand-off owns the view.
   */
  guest(at: ViewHandle, make: GuestMake, opts: { model: Float32Array }): { dispose(): void };
  /**
   * Sets a scheduler flag (a hold rule's input). Under `?stage-test` a flag set from outside the stage's frame and its flag listeners goes into the
   * input log as a `flag` event, so a seek sets it again in time order with the other events. `reduced` is the stage's own flag: setting it here throws. A
   * section that opens on a click sets its open flag here and does the open's work in `onFlag`, so a replay opens it too. While a seek replays the
   * page, and once it has halted it, such a set is ignored: the seek's replay alone says what the page shows.
   */
  setFlag(name: string, v: boolean): void;
  /**
   * Calls `fn(v)` each time flag `name` changes: when the page sets it, when a seek replays a logged `flag` event, and when a seek puts it back
   * to the value it had before it was first set. Act on it at once: the gate's live play and a seek step alike, so a change lands on the same step
   * in both. Navigation and flags set inside `fn` are not logged: the replay makes them again. Returns the function that removes the listener.
   */
  onFlag(name: string, fn: (v: boolean) => void): () => void;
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
  /**
   * Puts one view at beat `beat`, `t` seconds in, and draws once. It halts the live loop. The scene goes back to its start (its `reset`, its random
   * stream) and gets one update with `s.t` = `t`, so one beat and time always give one picture. The page clock and the other views stay as they are.
   */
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
  headless?: boolean;
  /**
   * The smallest render scale the governor may step down to when a moving picture runs slow on average (over 21 ms for 1.2 s of moving frames).
   * Default 0.58; 1 turns that step off. A still picture always draws at full size: a view moves on a frame its scene answered neither `same` nor
   * `rest`, and while a hand-off runs.
   */
  minScale?: number;
  /**
   * Lets the governor step down at once when a move misses frames (two in a row over 20 ms), to this scale at the lowest, in (0, 1]: for a camera
   * glide that must stay smooth from its first frames. Left out or 1: only the slower average rule (`minScale`) steps down.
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
 * The default margin, CSS px: the largest `maxScrollStep` seen in two hand flicks on a phone, 240 and 234 px. No headroom is added on top of the measure.
 */
const DEFAULT_MARGIN = 240;
/** Rounding noise in a sum of steps, seconds: under it two times are one grid step. */
const GRID_EPS = 1e-9;


/**
 * The window height the canvas is sized from, CSS px: the larger of the root's client height and `innerHeight`. On iOS Safari the client height
 * stays at the toolbar-shown height while `innerHeight` grows as the toolbar collapses; the larger one leaves no bottom strip without a scene.
 * src: measured on a phone: at the end of the run clientHeight was 695 and innerHeight 735.
 */
function windowHeight(): number {
  return Math.max(1, document.documentElement.clientHeight || 0, innerHeight || 0);
}

/**
 * False for a window with no height (`windowHeight()` floors it at 1): a hidden tab, a preview pane not yet shown, a collapsed frame. Its size
 * says nothing about the margin, so the margin's bound is checked at the first real size instead.
 */
function hasHeight(h: number): boolean {
  return h > 1;
}

/**
 * The fixed order of the views (the document order of their placeholders, with the view id as the tie-break: two views
 * registered in the order their lazy chunks arrived, and two seeks to one moment saw the order flip). Placeholders in the document come
 * first, in document order; then those not in it. Two equal positions, two placeholders not in the document, or two in different trees go by id.
 */
function viewOrder(a: { id: string; el: Element }, b: { id: string; el: Element }): number {
  const inA = a.el.isConnected;
  const inB = b.el.isConnected;
  if (inA !== inB) return inA ? -1 : 1;
  if (inA && a.el !== b.el) {
    const pos = a.el.compareDocumentPosition(b.el);
    if (!(pos & Node.DOCUMENT_POSITION_DISCONNECTED)) {
      if (pos & Node.DOCUMENT_POSITION_FOLLOWING) return -1;
      if (pos & Node.DOCUMENT_POSITION_PRECEDING) return 1;
    }
  }
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** Side of a parked view's target, pixels: a parked view's target shrinks to 2 x 2 pixels. */
const PARKED_SIDE = 2;
/** The target a scene's warm moments draw into before its first picture. A program does not depend on the size, so it is small. */
const MOMENT_SIZE = { w: 64, h: 40 };
/** How many late builds `state().lateBuilds` keeps: enough to name the places, not a log. */
const LATE_KEPT = 40;

type Status = "loading" | "ready" | "failed";

/** The scene call a rule was broken in. */
type Phase = "create" | "update" | "render" | "dispose" | "outside";
type Hygiene = { view: string; phase: Phase; keys: string[] };

type View = {
  id: string;
  el: HTMLElement;
  def: SceneDef;
  edges: FadeEdges;
  clock: BeatClock;
  /** The clock a page gets: the same clock, with its navigation logged. */
  navClock: BeatClock;
  /** `ctx.random`'s stream. A seek starts it again from the view's seed. */
  rng: () => number;
  status: Status;
  /** Bumped on each build and on dispose, so a late `create` result is dropped. */
  gen: number;
  disposed: boolean;
  instance: SceneInstance | null;
  target: THREE.WebGLRenderTarget | null;
  side: Set<Target>;
  cut: Cutout | null;
  /** What the last frame left for the next one (`frame-memory.ts`). A seek starts it afresh. */
  mem: ViewMemory;
  /** The target holds no picture of the scene: just made, resized or brought back from parking (its contents are lost), or the scene rebuilt. */
  blank: boolean;
  mode: string;
  /** Stops watching the placeholder's size (`WakeWatch.observe`). */
  offResize: () => void;
  parked: boolean;
  /** The box size last passed to `scene.resize`. */
  sized: { w: number; h: number } | null;
  /** The view target handed to the scene call now running, for `ctx.isMainPass`. Null between calls. */
  main: THREE.WebGLRenderTarget | null;
  /** What the scene set with `s.grade`, over the default. */
  grade: Grade;
  finish: Finish;
  /** Warm-up: not started, running, or done. A view warms once per build. */
  warm: "none" | "running" | "done";
  /**
   * The moments listed by the scenes behind the view (`SceneInstance.warm`): settled once its first picture came, with every moment drawn by then, or
   * a film in their place; owed until then. Per build.
   */
  moments: "owed" | "settled";
  /** Ends a running warm-up at once and puts the scene's state back. Null when none runs. */
  stopWarm: (() => void) | null;
  /** The entry transition the view declared, for warm-up. */
  arriving: Arriving | null;
  /** The scene has drawn into the view's own target at least once. Warm-up is for views that have not. */
  rendered: boolean;
  /** Removes the placeholder's pointer listeners. */
  offPointer: () => void;
  /** Puts the placeholder back where solo mode took it from. Null outside solo mode. */
  offSolo: (() => void) | null;
  /** Guests drawn over the scene, in the order added. */
  guests: Guest[];
  /** The guests' shared layer, made at the first guest draw. */
  layer: GuestLayer | null;
  /** What the lenses of the view's last drawn picture reported. Null until its scene draws for real: a warm-up's draws are no picture. Per build. */
  lens: LensReport[] | null;
};

type Guest = { make: GuestMake; host: PaintHostShape; painter: Painter | null };

const area = (b: Box): number => b.w * b.h;

function intersect(a: Box, b: Box): Box {
  const x0 = Math.max(a.x, b.x);
  const y0 = Math.max(a.y, b.y);
  const x1 = Math.min(a.x + a.w, b.x + b.w);
  const y1 = Math.min(a.y + a.h, b.y + b.h);
  return { x: x0, y: y0, w: Math.max(0, x1 - x0), h: Math.max(0, y1 - y0) };
}

const isThenable = (v: unknown): v is PromiseLike<SceneInstance> =>
  typeof v === "object" && v !== null && typeof (v as { then?: unknown }).then === "function";

/**
 * One canvas behind the page that rides it, one renderer, one frame loop.
 * `view` binds a scene to a placeholder element; each frame the stage reads the placeholder's
 * cutout, renders the scene into its own target and composites it into the frame.
 */
export function createStage(opts: StageOptions = {}): Stage {
  const flags = readFlags(typeof location !== "undefined" ? location.search : "");
  /** `?scene=<id>`: the page shows that scene's view alone, in the whole window. */
  const solo = readSolo(typeof location !== "undefined" ? location.search : "");
  const m0 = opts.margin ?? DEFAULT_MARGIN;
  if (!(Number.isFinite(m0) && m0 >= 0)) throw new TypeError(`stage-kit: margin must be a number of CSS px, 0 or more (got ${String(m0)})`);
  /** The margin in force. Solo mode keeps the riding canvas with no margin: its page cannot scroll, so a margin would only cost pixels. */
  const margin = solo ? 0 : m0;
  /** The step wrapper (`StageOptions.commit`). */
  const commit = opts.commit ?? ((step: () => void): void => step());
  // A margin past PARK_SCREENS window heights would draw a view the scheduler parks (a view parks past two screens). A stage error.
  // A window with no height yet is not checked here: `fit` checks the first real size.
  const h0 = windowHeight();
  if (hasHeight(h0) && margin > PARK_SCREENS * h0) {
    throw new RangeError(`stage-kit: margin ${margin} px is more than ${PARK_SCREENS} window heights (${PARK_SCREENS * h0} px), so a view could be drawn and parked at once`);
  }
  // Under ?headless the buffer is kept (a test reads it). Under ?seek it is kept too: motion-kit's gate screenshots the page.
  // Parking, warm-up and the governor are off under ?headless and ?seek (a test or the gate sees a frame that depends on the clock alone).
  // ?live-sched turns them back on for the tests of those three.
  let made: THREE.WebGLRenderer | null = null;
  let glError: unknown = null;
  try {
    made = new THREE.WebGLRenderer({
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
      preserveDrawingBuffer: opts.headless === true || flags.headless || flags.seek,
    });
  } catch (e) {
    glError = e;
  }
  // With no WebGL2 a film page (`filmFallback`) gets a stage that draws nothing, so its video can still play (`Stage.film`). Every other
  // call of it does nothing, and the error is logged. A page that did not ask gets the error three.js threw, as before.
  if (made === null) {
    if (opts.filmFallback !== true) throw glError;
    return createNoGlStage(glError, { headless: opts.headless === true || flags.headless, seek: flags.seek, stageTest: flags.stageTest });
  }
  const renderer = made;
  renderer.debug.checkShaderErrors = opts.checkShaderErrors !== false || opts.headless === true || flags.headless || flags.seek || flags.stageTest;
  const sched = flags.liveSched || !(opts.headless === true || flags.headless || flags.seek);
  // The finishing pass encodes to sRGB, so scenes and the frame stay linear.
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.setClearColor(0x000000, 0);
  // The canvas rides the page, which avoids scroll lag on iOS: it sits in the document, not `position: fixed`, and each frame
  // moves to the window's place minus the margin (`place`, before step 7). Its holder (`shell`) is the containment: absolute at the
  // document origin, sized to the page's root box and the views (never past them), clipping the canvas. So the canvas never grows the
  // page's scroll size. The holder hangs off <html>, not <body>: solo mode's CSS and the gate's body walks never see it.
  const shell = document.createElement("div");
  shell.setAttribute("data-stage-kit", "");
  shell.style.cssText = "position:absolute;left:0;top:0;width:0;height:0;overflow:hidden;overflow:clip;z-index:-1;pointer-events:none;margin:0;padding:0;border:0";
  const canvas = renderer.domElement;
  canvas.style.cssText = "position:absolute;left:0;top:0;display:block;pointer-events:none;margin:0;padding:0;border:0";
  shell.appendChild(canvas);
  document.documentElement.appendChild(shell);

  // The banned calls throw for every caller from here on. The stage keeps the renderer's own methods in `bans.own`.
  const bans = banRenderer(renderer);
  // What the renderer looks like when no scene is running. Taken after the setup above and after every `fit`
  // (the first `fit` runs below), and again after a context restore.
  let baseline = snapshotRenderer(renderer);

  const caps: TargetCaps = detectCaps(renderer);
  const compositor = createCompositor();
  let finish = createFinish(renderer, { float: caps.float });
  const scheduler = opts.scheduler ?? createScheduler(opts);
  /** What the last frame left for the next one. A seek replaces it whole (`resetForSeek`). */
  let mem = freshFrameMemory(typeof window !== "undefined" ? window.scrollY : 0);
  const governor = createGovernor({ ...(opts.minScale !== undefined && { minScale: opts.minScale }), ...(opts.moveScale !== undefined && { moveScale: opts.moveScale }) });
  const slowWatch = createSlowWatch();
  /** The render scale the frame target and view targets were last sized for. The canvas keeps its full size. */
  let frameScale = 1;
  const clock = createPageClock();
  const views = new Map<string, View>();
  /**
   * Puts `views` in their fixed order (`viewOrder`). Each frame, each registration and each state read call it, so the draw order, the scheduler's
   * tie order and `state().views` never follow the order the views registered in.
   */
  function orderViews(): void {
    const now = [...views.values()];
    const sorted = [...now].sort(viewOrder);
    if (sorted.every((v, i) => v === now[i])) return;
    views.clear();
    for (const v of sorted) views.set(v.id, v);
  }
  /** The views in their fixed order now, for a state read between frames (a placeholder may have moved since the last frame). */
  function orderedViews(): View[] {
    orderViews();
    return [...views.values()];
  }
  const decisions = new Map<string, Decision>();
  /** The views whose scene `update` the stage really called in the last frame (the gate's `scheduler` judges these, not the decisions). */
  const ran = new Set<string>();
  const bindings = createBindings();
  const pageAnims = createPageAnimations();
  const players = new Map<string, BeatClock>();
  const playerSheets = new Map<string, CueSheet>();
  const playerHooks = new Map<string, PlayerHooks>();
  /** `ready(id)` callers still waiting: called when view `id`'s scene is made or player `id` registers */
  const readyWaiters = new Map<string, (() => void)[]>();
  const isReady = (id: string): boolean => players.has(id) || views.get(id)?.status === "ready";
  function wake(id: string): void {
    const fns = readyWaiters.get(id);
    if (!fns) return;
    readyWaiters.delete(id);
    for (const fn of fns) fn();
  }
  /** The input log records only under ?stage-test. A seek clears it and rebuilds it from the events it replays. */
  const inputLog = createInputLog();
  /** What a seek replays by default: the log a test loaded and the events recorded live. A seek never changes it; `inputLog` is what the page has seen up to the seek. */
  const source = createInputLog();
  /** True while a seek feeds events: a replayed event is not logged again by the live path. */
  let replaying = false;
  /**
   * Above 0 while the stage runs a frame or a flag listener. A navigation or a flag set then is the page's response to the stage (an arm in a
   * binding, a landing player's start in an open listener), which a replay makes again by running the same code, so it is not logged.
   */
  let derived = 0;
  /**
   * Logs an input of live play. Once a seek has halted the live loop for good (`halted`), the page shows the log's moments: what it does then
   * (a scroll the seek ends at heard as activity, an observer that fires after the replay, a value page code sets) is not live play's input,
   * so it logs nothing; logged, the next default seek replayed it from `source` (a page's scroll cue woke where live play's
   * did not). One rule for every page, in place of a guard in each piece of page code.
   */
  const note = (e: InputEvent): void => {
    if (flags.stageTest && !replaying && !halted && derived === 0) {
      inputLog.push(e);
      source.push(e);
    }
  };
  /** The tab counts as hidden for live frames only: a replay in a background tab still steps. */
  const tabHidden = (): boolean => document.hidden && !replaying;
  /** The page clock time (ms) each beat last started, as `owner.beat`. Motion-kit reads these as `events`. */
  const beatStarts: Record<string, number> = {};
  const lastBeat = new Map<string, number>();
  /** Reduced motion. One value feeds the scheduler's flag, the scheduler's frame input, the beat clocks, hand-offs and `s.reduced`. */
  let reduced = isReduced();
  /** The film (`Stage.film`), or null for a stage that never made one: every film branch below starts with this check. */
  let filmRun: FilmRun | null = null;
  /** Programs built in live frames after a picture had shown (`state().lateBuilds`). */
  const lateBuilds: { t: number; programs: number; views: string[]; ms: number | null }[] = [];
  const programCount = (): number => renderer.info.programs?.length ?? 0;
  /** Software drawing (SwiftShader, llvmpipe): a whole scene's moments take tens of seconds there, so nothing is drawn ahead of the first picture. */
  const software = isSoftware(renderer);
  /** Times the lenses' passes for the test hook `lensTiming`; off otherwise. */
  const lensTimer = createGpuTimer(renderer.getContext() as WebGL2RenderingContext, software);
  /** The film view drew in the frame that ran last (a warm-up frame is counted only when it did). */
  let filmDrew = false;
  /** The film view whose hand-off run the hand-offs were asked to draw this frame: it counts as drawn only once the run's render is through. */
  let filmRunAsked: string | null = null;
  /** The film's video rests (`FilmRun.resting`): the film view and its run are held and change nothing, so they do not keep the loop awake. */
  const filmRests = (): boolean => filmRun !== null && filmRun.drives() && filmRun.state() !== "live" && filmRun.resting();
  scheduler.setFlag("reduced", reduced);
  const unwatchReduced = watchReduced((r) => {
    reduced = r;
    if (r) filmRun?.off("reduced motion");
    scheduler.setFlag("reduced", r);
    // Every scene draws again, so the end state shows at once.
    for (const v of views.values()) v.mem.needsRender = true;
    rouse();
  });

  let frameTarget: THREE.WebGLRenderTarget | null = null;
  /** The window size the canvas was last fitted to, CSS px (the height from `windowHeight`). */
  let win = { w: 1, h: 1 };
  /** The margin passed the bound at a later window size; the error is logged once. */
  let overBound = false;
  let ratio = 1;
  /** The canvas, the frame target and how a CSS box lands on them, all in whole pixels. Made in `fit` only. */
  let grid: Grid = gridFor(1, 1, margin, 1, 1, caps);
  /** The device's own buffer px per CSS px (`devicePixelRatio`), read at each `fit`: `ctx.pixelRatio()` of a scene that declares `maxRatio` caps it. */
  let deviceRatio = 1;
  let lost = false;
  let disposed = false;
  let raf = 0;
  /**
   * Asleep: the last `QUIET_FRAMES` live frames found the page quiet (`quiet`), so the loop asked for no next frame. Anything that can change the picture wakes it
   * (`rouse`). While it sleeps the page clock still follows the wall clock: `catchUp` moves it on before any input is logged or the time is read,
   * as if every frame skipped had run and changed nothing. So a log records the times live play had, and a seek replays the same picture.
   */
  let asleep = false;
  /** While asleep and the tab is shown: the wall time (ms, the frames' timebase) the clock has caught up to. Null while awake or hidden. */
  let idleFrom: number | null = null;
  /** Live frames run so far (`__stage.frames()`): the gate tells the frames the stage drew from those it slept through. */
  let liveFrames = 0;
  /** A near view still owes its warm-up (the scheduler has not admitted it yet): the stage stays awake until it has warmed. */
  let warmOwed = false;
  /** The wall clock, ms, in the timebase of the frames' timestamps. Read only to catch a sleeping clock up. */
  const wallNow = (): number => performance.now(); // motion-kit:clock
  /** Moves a sleeping page clock on to the wall clock. A catch-up is not a stall: the frames it stands for would have changed nothing, so it logs no gap. */
  function catchUp(): void {
    if (!asleep || idleFrom === null || halted) return;
    const w = wallNow();
    if (w <= idleFrom) return;
    // A clock that follows a film's resting video stands where the video stands; the wall time still counts as slept, so the frame back is no gap.
    if (holdLive) {
      // Step by step, so the sum is the one a seek's steps make; what is left over waits.
      let left = (w - idleFrom) / 1000;
      for (; left >= STEP - GRID_EPS; left -= STEP) if (!clock.following) clock.set(clock.t + STEP);
      idleFrom = w - Math.max(0, left) * 1000;
      return;
    }
    if (!clock.following) clock.set(clock.t + (w - idleFrom) / 1000);
    idleFrom = w;
  }
  /** Wakes a sleeping stage: the clock catches up to now, and the loop asks for a frame. A no-op while awake. */
  function rouse(): void {
    if (!asleep || halted || disposed) return;
    catchUp();
    asleep = false;
    mem.quiet = 0;
    // The next frame's length counts from where the clock caught up to; a hidden tab's frame back counts none.
    mem.last = idleFrom ?? undefined;
    idleFrom = null;
    raf = kitFrame(loop); // motion-kit:clock
  }
  /** A seek stops the live loop for good: the page then holds the moment it was seeked to. */
  let halted = false;
  /** The pending barrier (Stage.pending). A hidden tab draws no frames, so a replay held there waits until the tab is shown. */
  const pendingWork = createPending({ frame: (cb) => void kitFrame(cb) });
  /**
   * Under the `hold` test hook (the gate's log feed): the live loop holds the page clock while work is pending, and runs in whole 1/60 s steps
   * (`heldSteps`), as a seek does. So every input it logs falls on a step's start, and a seek replays the run it recorded step for step, on a screen of
   * any refresh rate and on frames of uneven length. Live play never sets it.
   */
  let holdLive = false;
  /** True after the tab was hidden or the context lost: the next live frame's length is that pause, not a stall, so it gives no gap. */
  let noGap = false;
  /** Each seek's number: a seek held at the barrier ends when a later one has started. */
  let seekGen = 0;
  /**
   * Where the last seek or step left the page, while nothing else has moved it: the time it drew at and, when every step it ran was a whole 1/60 s
   * one (`gridSteps`), how many. `stepTo` goes on from `steps`. A hand-off still, a scene still, a fed event or a loaded log clear it.
   */
  let stepped: { ms: number; steps: number | null } | null = null;
  /** The scroll position the current seek ends at; the window waits there while the seek holds. */
  let seekEndY = 0;
  /** The last scroll position the log holds, so the scroll event a replay causes is not logged again. */
  let scrollSeen = 0;

  // ---- page flags ----

  /** Each page flag's value as the stage last set it, and the value it had before the page first set it (a seek puts it back there). */
  const flagNow = new Map<string, boolean>();
  const flagStart = new Map<string, boolean>();
  /**
   * The flags that are inputs: logged by the live path or held by a loaded log. A seek puts only these back to their first value, since only they are
   * set again by the replay. A flag set from inside a frame or a flag listener is derived, so it is not an input and is not put back. A flag a page
   * sets through `setFlag` from outside a frame (a click handler, an IntersectionObserver or scroll callback) is logged as an input, whatever it reads.
   * So a window reading itself goes to the scheduler (`scheduler.setFlag`) and is never logged; a page flag derived from one, when a seek must land
   * it, goes through `setFlag` and is logged as a flag, and a seeked page's own sets are ignored (`ownAfterSeek`).
   */
  const inputFlags = new Set<string>();
  const flagSubs = new Map<string, Set<(v: boolean) => void>>();
  /**
   * Sets flag `name` on the scheduler and, when it changed, calls its listeners (their navigation and flags are not logged).
   */
  function applyFlag(name: string, v: boolean): void {
    const was = flagNow.has(name) ? (flagNow.get(name) as boolean) : (scheduler.inspect().flags[name] ?? false);
    if (!flagStart.has(name)) flagStart.set(name, was);
    flagNow.set(name, v);
    scheduler.setFlag(name, v);
    if (was === v) return;
    derived++;
    try {
      for (const fn of [...(flagSubs.get(name) ?? [])]) fn(v);
    } finally {
      derived--;
    }
  }
  /**
   * A page's own set (from outside a frame and a flag listener) while a seek replays the page or after it halted it: the seek, not the page, says
   * what the moment shows, so the set is neither logged (`note`) nor applied. Applied, an observer heard during a replay's hold or after it (a
   * section's "busy" from a reading the replay had not reached) moved a flag the replay then found already set, and the replay's own set of it was
   * dropped as no change (a replay held the section without "busy" where live play held it busy).
   */
  const ownAfterSeek = (): boolean => (replaying || halted) && derived === 0;
  function setPageFlag(name: string, v: boolean): void {
    // The scheduler would hear it and the stage would not: the views would hold as if at rest while every clock ran on.
    if (name === "reduced") throw new Error('stage: the flag "reduced" is the stage\'s own, read from the page (prefers-reduced-motion, or data-motion="reduced" on <html>)');
    if (ownAfterSeek()) return;
    rouse();
    if (flags.stageTest && !replaying && derived === 0) inputFlags.add(name);
    note({ t: clock.t, kind: "flag", name, v });
    applyFlag(name, v);
  }

  /** Named string values: as for flags, the value now, the value before the first set (a seek puts it back), the ones that are inputs, the listeners. */
  const valueNow = new Map<string, string | undefined>();
  const valueStart = new Map<string, string | undefined>();
  const inputValues = new Set<string>();
  const valueSubs = new Map<string, Set<(value: string | undefined) => void>>();
  function applyValue(name: string, value: string | undefined): void {
    const was = valueNow.get(name);
    if (!valueStart.has(name)) valueStart.set(name, was);
    valueNow.set(name, value);
    if (was === value) return;
    derived++;
    try {
      for (const fn of [...(valueSubs.get(name) ?? [])]) fn(value);
    } finally {
      derived--;
    }
  }
  function setPageValue(name: string, value: string): void {
    if (ownAfterSeek()) return;
    rouse();
    if (flags.stageTest && !replaying && derived === 0) inputValues.add(name);
    note({ t: clock.t, kind: "value", name, value });
    applyValue(name, value);
  }

  // ---- size ----

  /**
   * Matches the canvas to the window and the frame target to the canvas times the governor's scale (`gridFor`). The canvas keeps its full size at
   * every scale; the finishing pass reads the (smaller) frame by uv, and the bloom pyramid, built from the frame, shrinks with it.
   */
  function fit(): void {
    const w = Math.max(1, document.documentElement.clientWidth || innerWidth);
    const h = windowHeight();
    // The canvas is the window plus the margin above and below it. The ratio is the device's own at every window size (`pixelRatioFor`).
    // The GPU's largest side holds the canvas too: a drawing buffer past it would be shrunk by the browser.
    const dpr = window.devicePixelRatio || 1;
    deviceRatio = dpr;
    const pr = pixelRatioFor(w, h, dpr, { side: caps.maxSize, canvasHeight: h + 2 * margin });
    const resized = !(frameTarget && w === win.w && h === win.h && pr === ratio);
    const scale = governor.scale;
    const rescaled = scale !== frameScale;
    if (!resized && !rescaled) return;
    if (resized) {
      win = { w, h };
      ratio = pr;
      bans.own.setPixelRatio(pr);
      // The window shrank under the margin's bound after the stage was made: the same stage error, once; the drawn band is held to the bound.
      if (hasHeight(h) && margin > PARK_SCREENS * h && !overBound) {
        overBound = true;
        console.error(`stage-kit: margin ${margin} px is more than ${PARK_SCREENS} window heights (${PARK_SCREENS * h} px) at this window size; views are drawn only within ${PARK_SCREENS} heights`);
      }
    }
    frameScale = scale;
    grid = gridFor(w, h, margin, pr, scale, caps);
    if (resized) {
      bans.own.setSize(grid.css.w, grid.css.h, false);
      canvas.style.width = `${grid.css.w}px`;
      canvas.style.height = `${grid.css.h}px`;
      baseline = snapshotRenderer(renderer);
    }
    if (!frameTarget) frameTarget = makeTarget(grid.frame.w, grid.frame.h, caps, { depth: false, samples: 0 });
    else frameTarget.setSize(grid.frame.w, grid.frame.h);
  }

  // ---- the riding canvas ----

  /** How far the shell may reach, document CSS px: the root's box and every view's seen box, at least the window. Read in step 3. */
  let reach = { w: 1, h: 1 };
  /** The last values written, so a still page writes no style. */
  let shellSize = "";
  let placedAt = "";

  /** The margin of the drawn band: the margin, held to PARK_SCREENS window heights (see `fit`). */
  const bandMargin = (): number => Math.min(margin, PARK_SCREENS * win.h);

  /**
   * A window box in the canvas's coordinates: the canvas starts `grid.lead` (the margin, on a whole pixel) above the window. The one place the offset is added; the composite
   * and the finishing pass both take boxes through it, and every box the stage reports stays in window coordinates.
   */
  const toCanvas = (b: Box): Box => ({ x: b.x, y: b.y + grid.lead, w: b.w, h: b.h });
  const cutToCanvas = (c: Cutout): Cutout => ({ ...c, box: toCanvas(c.box), clip: c.clip ? toCanvas(c.clip) : null });

  /**
   * Moves the canvas to the window's place minus the margin, for the scroll position step 3 read. The shell is sized to `reach`, which never
   * passes the page's own scroll size, so the canvas it clips adds nothing to it. Runs before step 7.
   */
  function place(): void {
    // Whole pixels, rounded down: a fraction rounded up could add a pixel to the page's scroll size.
    const size = `${Math.floor(reach.w)}px ${Math.floor(reach.h)}px`;
    if (size !== shellSize) {
      shellSize = size;
      shell.style.width = `${Math.floor(reach.w)}px`;
      shell.style.height = `${Math.floor(reach.h)}px`;
    }
    const at = `translate(${mem.readAt.x}px, ${mem.readAt.y - grid.lead}px)`;
    if (at !== placedAt) {
      placedAt = at;
      canvas.style.transform = at;
    }
  }

  // ---- rules for a shared renderer ----

  const hygiene: Hygiene[] = [];
  const warned = new Set<string>();

  /** Lists a violation for `?stage-test`, once per distinct entry, and warns once per view and key. */
  function record(view: string, phase: Phase, keys: string[]): void {
    if (keys.length === 0) return;
    const same = hygiene.some((e) => e.view === view && e.phase === phase && e.keys.join() === keys.join());
    if (!same) hygiene.push({ view, phase, keys });
    for (const k of keys) {
      const id = `${view}\u0000${k}`;
      if (warned.has(id)) continue;
      warned.add(id);
      console.warn(`stage-kit: scene "${view}" broke a renderer rule in ${phase}: ${k}`);
    }
  }

  /** The id of the view whose scene call is running now (read by the gate's `no-screen-writes`), or null between calls. */
  let spanView: string | null = null;

  /**
   * Runs one scene call (or a view's update and render as one span) with the renderer guarded. The settings are restored after it, a rule broken is
   * recorded, and a throw still reaches the caller. `main` is the view target the call was handed.
   */
  function guarded<T>(v: View, phase: Phase | (() => Phase), main: THREE.WebGLRenderTarget | null, fn: () => T): T {
    // Whatever ran since the last span (an async continuation, a listener) is not this scene's doing.
    checkOutside();
    // Every span compares against the stage's baseline, with the view target bound when the call has one.
    const g = guardRenderer(renderer, { base: { ...baseline, ...(main && { renderTarget: main }) }, bans });
    if (main) renderer.setRenderTarget(main);
    v.main = main;
    const outer = spanView;
    spanView = v.id;
    try {
      return fn();
    } finally {
      spanView = outer;
      v.main = null;
      record(v.id, typeof phase === "function" ? phase() : phase, g.release());
      if (main) renderer.setRenderTarget(null);
    }
  }

  /** Records and undoes whatever changed the renderer since the last span. */
  function checkOutside(): void {
    record("unknown", "outside", driftRenderer(renderer, baseline, bans));
  }

  /** An async `create` has settled: what it did after its first await is recorded against its view. */
  function settle(v: View, gen: number): void {
    if (v.disposed || v.gen !== gen) checkOutside();
    else record(v.id, "create", driftRenderer(renderer, baseline, bans));
  }

  function disposeInstance(v: View, inst: SceneInstance): void {
    guarded(v, "dispose", null, () => inst.dispose());
  }

  // ---- views ----

  /** Frees only the view's own target. A zero-size box or a resize uses this; side targets belong to the scene. */
  function freeMainTarget(v: View): void {
    v.target?.dispose();
    v.target = null;
    v.layer?.dispose();
    v.layer = null;
  }

  /** One `ViewCamera` per scene instance (null: a view with none), filled again on every read, so a read allocates nothing. */
  const cameras = new WeakMap<object, ViewCamera>();
  const NO_SCENE = {};

  /**
   * What `s.camera` and a guest's host read: the camera of the scene being stepped (a hand-off side is not the view's own scene), the view's
   * box, the buffer px per CSS px and the render scale. Read live: a camera moved in `update` reads true in the same frame.
   */
  function viewCamera(v: View, scene: SceneInstance | null = v.instance): ViewCamera {
    const key = scene ?? NO_SCENE;
    let into = cameras.get(key);
    if (!into) cameras.set(key, (into = makeViewCamera()));
    return readCamera(scene?.camera, { boxCss: v.cut?.box ?? { x: 0, y: 0, w: 0, h: 0 }, dpr: ratio, q: frameScale }, into);
  }

  /**
   * Draws the view's guests into their layer and composites it over the scene in `target`. Call inside the view's guarded span after the
   * scene's render. The guests' GL state is never three.js's: `resetState` runs after them, and the render target is bound again.
   */
  function drawGuests(v: View, target: THREE.WebGLRenderTarget): void {
    // in the view target's own format: a `resample` view's target is 8-bit on a float stage, and a guest layer is drawn over it as on the 8-bit path
    const layer = (v.layer ??= createGuestLayer(viewFormat(caps, v.def.resample).caps, v.id));
    layer.begin(renderer, target.width, target.height);
    try {
      for (const g of v.guests) {
        g.painter ??= g.make(g.host);
        g.painter.draw(timeOf(v));
      }
    } finally {
      renderer.resetState();
      renderer.setRenderTarget(target);
    }
    layer.over(renderer, target);
  }

  /** Disposes the guests' painters inside a guarded span. A painter that throws is logged; the rest still go. */
  function disposeGuests(v: View): void {
    if (!v.guests.some((g) => g.painter)) return;
    try {
      guarded(v, "dispose", null, () => {
        try {
          for (const g of v.guests) {
            try {
              g.painter?.dispose?.();
            } catch (e) {
              console.error(`stage-kit: a guest of "${v.id}" threw in dispose: ${String(e)}`);
            }
            g.painter = null;
          }
        } finally {
          renderer.resetState();
        }
      });
    } catch {
      // The context is gone; the guests' GPU objects went with it.
    }
  }

  /** Frees the view's own target and every side target it made. For fail, dispose and context restore. `listed`: they stay the view's (`onRestored`). */
  function freeTargets(v: View, listed = false): void {
    freeMainTarget(v);
    for (const t of v.side) t.dispose();
    if (!listed) v.side.clear();
  }

  function fail(v: View, err: unknown): void {
    if (v.status === "failed") return;
    v.status = "failed";
    v.mode = "failed";
    console.error(`stage-kit: scene "${v.id}" failed: ${err instanceof Error ? err.message : String(err)}`);
    try {
      if (v.instance) disposeInstance(v, v.instance);
    } catch {
      // The scene is already broken; its own cleanup may throw too.
    }
    v.instance = null;
    disposeGuests(v);
    freeTargets(v);
    // A failed view must not hold a heavy slot.
    scheduler.unregister(v.id);
  }

  /**
   * Puts `inst`, a scene of view `v`, back where its `create` left it: its own `reset`, and what the stage holds for it (the grade it set, its random
   * stream). Every way back to the start calls this one: a seek, a still, the end of a warm-up, the moments drawn before a first picture. The stream
   * starts again on both sides of `reset`, so a number drawn there leaves the first update its own.
   */
  function toStart(v: View, inst: SceneInstance | null = v.instance): void {
    v.grade = mergeGrade(DEFAULT_GRADE, {});
    v.rng = createRandom(seedOf(v.id));
    if (!inst?.reset) return;
    guarded(v, "update", null, () => inst.reset?.());
    v.rng = createRandom(seedOf(v.id));
  }

  /**
   * The scenes a visitor saw play before the context was lost, and that play on after it (`onRestored`). A warm-up or a moment draw ends by putting the
   * scene back to its start, so none is made for these: what the card lost they build again at their next picture.
   */
  const playsOn = new WeakSet<SceneInstance>();

  /** `inst` is view `v`'s scene from here. `kept`: it was before, too (`onRestored`). */
  function adopt(v: View, inst: SceneInstance, kept = false): void {
    v.instance = inst;
    momentsDrawn.delete(inst);
    // What `create` drew takes nothing from play: the first update draws the numbers it draws after a seek. A kept scene draws its next ones.
    if (!kept) v.rng = createRandom(seedOf(v.id));
    v.status = "ready";
    v.mem.needsRender = true;
    v.blank = true;
    v.sized = null;
    v.warm = playsOn.has(inst) ? "done" : "none";
    v.moments = "owed";
    v.rendered = false;
    v.lens = null;
    wake(v.id);
  }

  /** What a view's scene (and its hand-offs) get: the shared renderer, and side targets tagged with this view. */
  function makeCtx(v: View): StageContext {
    return {
      THREE,
      renderer,
      target(w, h, o) {
        const t = makeTarget(w, h, caps, {
          owner: v.id,
          ...(o?.depth !== undefined && { depth: o.depth }),
          ...(o?.samples !== undefined && { samples: o.samples }),
        });
        v.side.add(t);
        return t;
      },
      isMainPass: (t) => t !== null && t === v.main,
      random: () => v.rng(),
      pixelRatio: () => sceneRatioFor(ratio, deviceRatio, v.def.maxRatio),
      // A lens belongs to the picture it is drawn into: a hand-off may draw a scene that another view made (`Side`).
      lens: {
        report: (r) => void views.get(spanView ?? v.id)?.lens?.push(r),
        timed: (run) => lensTimer.timed(spanView ?? v.id, run),
      },
    };
  }

  /** Calls the scene's `create`. A throw or a rejection fails this view only. */
  function build(v: View): void {
    v.status = "loading";
    // A scene made again (after a lost context) starts as the first one did: the numbers it draws, and no grade of its own.
    v.rng = createRandom(seedOf(v.id));
    v.grade = mergeGrade(DEFAULT_GRADE, {});
    const gen = ++v.gen;
    const ctx = makeCtx(v);
    let made: SceneInstance | PromiseLike<SceneInstance>;
    try {
      made = guarded(v, "create", null, () => v.def.create(ctx));
    } catch (e) {
      fail(v, e);
      return;
    }
    if (isThenable(made)) {
      pendingWork.add(made, `create ${v.id}`);
      made.then(
        (inst) => {
          settle(v, gen);
          if (v.disposed || v.gen !== gen) {
            try {
              disposeInstance(v, inst);
            } catch (e) {
              console.error(`stage-kit: scene "${v.id}" threw in dispose: ${String(e)}`);
            }
          }
          else adopt(v, inst);
        },
        (e: unknown) => {
          settle(v, gen);
          if (!v.disposed && v.gen === gen) fail(v, e);
        },
      );
    } else {
      adopt(v, made);
    }
  }

  function disposeView(v: View): void {
    if (v.disposed) return;
    v.disposed = true;
    v.gen++;
    try {
      if (v.instance) disposeInstance(v, v.instance);
    } catch (e) {
      console.error(`stage-kit: scene "${v.id}" threw in dispose: ${String(e)}`);
    }
    v.instance = null;
    v.offPointer();
    // The element is the page's: it gets back the cursor the scene set and the pointer it held.
    releasePointers(v.el);
    v.offResize();
    v.offSolo?.();
    disposeGuests(v);
    freeTargets(v);
    handoffs.drop(v.id);
    scheduler.unregister(v.id);
    views.delete(v.id);
    decisions.delete(v.id);
    forgetBeats(v.id, v.def.sheet);
    rouse();
  }

  /**
   * A view's grain by depth for the finishing pass (`SceneDef.grainDepth`), or null for full grain: its target holds a resolved depth texture,
   * no hand-off draws over its picture, and its scene's camera is perspective (the depth is turned into metres with its near and far).
   */
  function grainDepthOf(v: View): FinishDepth | null {
    const g = v.def.grainDepth;
    const tex = v.target?.depthTexture;
    if (g === undefined || !tex || handoffs.owns(v.id)) return null;
    const cam = v.instance?.camera as THREE.PerspectiveCamera | undefined;
    if (!cam?.isPerspectiveCamera) return null;
    return { texture: tex, near: cam.near, far: cam.far, grain: g };
  }

  /** The size in whole pixels a view's box lands on in the frame target, and a new target of that size in the view's format. */
  function viewTarget(v: View, box: Box): { w: number; h: number; make: () => THREE.WebGLRenderTarget } {
    // in canvas coordinates, where the compositor's `texelBox` snaps the same box: the canvas starts above the window
    const cb = toCanvas(box);
    const w = snappedSide(cb.x, cb.w, grid.sx, caps);
    const h = snappedSide(cb.y, cb.h, grid.sy, caps);
    const make = (): THREE.WebGLRenderTarget => {
      const f = viewFormat(caps, v.def.resample);
      return makeTarget(w, h, f.caps, { owner: v.id, samples: v.def.samples, depth: f.depth, depthTexture: v.def.grainDepth !== undefined });
    };
    return { w, h, make };
  }

  /** Allocates or resizes a view's target to its box. Frees it for a box with no area. */
  function ensureTarget(v: View, box: Box): void {
    if (!(box.w > 0 && box.h > 0)) {
      freeMainTarget(v);
      return;
    }
    const { w, h, make } = viewTarget(v, box);
    if (!v.target) {
      v.target = make();
      v.mem.needsRender = true;
      v.blank = true;
    } else if (v.target.width !== w || v.target.height !== h) {
      v.target.setSize(w, h);
      v.mem.needsRender = true;
      v.blank = true;
    }
    if (v.parked) {
      v.parked = false;
      v.mem.needsRender = true;
      v.blank = true;
    }
  }

  function park(v: View): void {
    v.parked = true;
    if (v.target && (v.target.width !== PARKED_SIDE || v.target.height !== PARKED_SIDE)) v.target.setSize(PARKED_SIDE, PARKED_SIDE);
    const lt = v.layer?.target;
    if (lt && (lt.width !== PARKED_SIDE || lt.height !== PARKED_SIDE)) lt.setSize(PARKED_SIDE, PARKED_SIDE);
  }

  /**
   * How many of the moments each scene lists have been drawn, in order: a warm-up cut short leaves the rest. A scene made again owes all of them, and
   * after a lost context every scene does.
   */
  let momentsDrawn = new WeakMap<SceneInstance, number>();

  /** One guarded draw per moment `scene` lists and has not had drawn, into `target()`. */
  function momentDraws(v: View, scene: SceneInstance, target: () => THREE.WebGLRenderTarget): (() => void)[] {
    const from = momentsDrawn.get(scene) ?? 0;
    return (scene.warm ?? []).slice(from).map((m, i) => () => {
      guarded(v, "render", target(), () => m.draw(target()));
      momentsDrawn.set(scene, from + i + 1);
    });
  }

  /**
   * Draws every moment still owed by the scenes behind view `v`, all at once, just before its first live picture: all of them for a view that shows at
   * once, those a warm-up had no time for, those of the other side of a hand-off. A stall here is a longer wait for the
   * first picture; the same programs built later would freeze a picture that already moves. A film's video covers the wait and its warm list the
   * programs, so with a film nothing is drawn here, unless it goes off before live has shown.
   */
  function momentsFirst(v: View): void {
    if (v.moments !== "owed" || !sched || replaying) return;
    if (filmRun !== null && v.el === filmRun.el && filmRun.state() !== "off") {
      // A frame of the film's own warm list is drawn behind the video; any other frame here is live's.
      if (filmRun.warmAt() === null) v.moments = "settled";
      return;
    }
    v.moments = "settled";
    if (software) return;
    const scenes = new Set<SceneInstance>([...(v.instance ? [v.instance] : []), ...handoffs.scenes(v.id)]);
    // A side that another view shows now has drawn its moments there, and must not go back to its start in the middle of its play.
    for (const o of views.values()) {
      if (o === v || !o.rendered) continue;
      if (o.instance) scenes.delete(o.instance);
      for (const sc of handoffs.scenes(o.id)) scenes.delete(sc);
    }
    for (const sc of scenes) if (playsOn.has(sc)) scenes.delete(sc);
    if (![...scenes].some((sc) => (sc.warm?.length ?? 0) > (momentsDrawn.get(sc) ?? 0))) return;
    const small = makeTarget(MOMENT_SIZE.w, MOMENT_SIZE.h, caps, { owner: v.id });
    try {
      for (const sc of scenes) {
        const draws = momentDraws(v, sc, () => small);
        for (const draw of draws) draw();
        // A side of the hand-off may be another view's own scene: that view's stream goes back with it.
        if (draws.length > 0) toStart([...views.values()].find((o) => o.instance === sc) ?? v, sc);
      }
    } finally {
      small.dispose();
    }
  }

  /** A warm-up is still to come for the view: its scene is made, and nobody has seen it. A hand-off that is not its declared entry draws other scenes. */
  const warmable = (v: View): boolean => v.warm === "none" && v.status === "ready" && !v.rendered && !v.mem.drawn && v.instance !== null && (!handoffs.owns(v.id) || v.arriving !== null) && v.cut !== null;

  /** Starts warm-up for a view that came within one screen, once, when the scheduler admits a build for it. Each draw waits while the build is denied. */
  function maybeWarm(v: View): void {
    if (!warmable(v) || !v.instance || !v.cut) return;
    if (!scheduler.admits("build", v.id)) return;
    v.warm = "running";
    const gen = v.gen;
    const inst = v.instance;
    // Scratch targets are the size the view's own would be, so a draw costs what a live one does.
    const box = v.cut.box;
    const { w, h, make } = viewTarget(v, box);
    const scratch = make();
    const sides: THREE.WebGLRenderTarget[] = [];
    let cancelled = false;
    let drew = 0;
    let finished = false;
    const arriving = v.arriving;
    /**
     * The view is still this build and has not drawn for real, and no hand-off owns its picture. A view that declared `arriving` is warmed even when a
     * run already owns it: such a run waits at p 0 until the view comes in (it steps only a view that is ready and updating), so it has drawn nothing yet.
     */
    const live = (): boolean =>
      !cancelled && !halted && !disposed && !v.disposed && v.gen === gen && v.instance === inst && v.status === "ready" && !v.mem.drawn && !v.rendered && (!handoffs.owns(v.id) || arriving !== null);
    /** Puts the scene back as `create` left it, and has it size itself again on its first real frame. */
    const finish = (): void => {
      if (finished) return;
      finished = true;
      if (drew === 0 || v.disposed || v.gen !== gen || v.instance !== inst || v.status !== "ready") return;
      try {
        toStart(v);
      } catch (e) {
        fail(v, e);
      }
      v.sized = null;
    };
    v.stopWarm = () => {
      cancelled = true;
      finish();
    };
    /** One update then one render of `scene` into `target`, each its own guarded span. `call` runs before the update (enter or exit). */
    const draw = (scene: SceneInstance, target: THREE.WebGLRenderTarget, s: FrameState, call?: (sc: SceneInstance) => void): void => {
      guarded(v, "update", target, () => {
        scene.resize?.(box);
        call?.(scene);
        scene.update(s);
      });
      guarded(v, "render", target, () => {
        renderer.setClearColor(0x000000, 0);
        renderer.clear(true, true, true);
        scene.render(target, s);
      });
    };
    // `grade` calls land nowhere: a warm-up must not set the view's grade.
    const none = (): void => undefined;
    let hand: ReturnType<HandoffDef["create"]> | null = null;
    warm({
      sheet: v.def.sheet,
      draw(c) {
        drew++;
        draw(inst, scratch, frameState(v, WARM_DT, none, c));
      },
      momentDraws: () => momentDraws(v, inst, () => scratch).map((one) => () => (drew++, one())),
      arrivingDraws: (probes) => {
        if (!arriving) return [];
        const a = makeTarget(w, h, caps, { owner: v.id });
        const b = makeTarget(w, h, caps, { owner: v.id });
        sides.push(a, b);
        const to: Side = { kind: "scene", scene: inst };
        // The from scene is never called: it may be live elsewhere. A cleared scratch target in the stage's target format stands in for
        // its picture, so the def compiles the programs it will use. A still from side is read as it is.
        const from: Side = arriving.from.kind === "still" ? arriving.from : { kind: "still", texture: a.texture };
        guarded(v, "render", a, () => {
          renderer.setClearColor(0x000000, 0);
          renderer.clear(true, true, true);
        });
        return probes.map((p) => (): void => {
          drew++;
          const s = frameState(v, WARM_DT, none);
          draw(inst, b, s, (sc) => sc.enter?.(p, s));
          const ctx = makeCtx(v);
          hand ??= guarded(v, "create", null, () => arriving.def.create(ctx));
          const run = hand;
          const A = from.kind === "still" ? from.texture : null;
          guarded(v, "render", scratch, () => {
            renderer.setClearColor(0x000000, 0);
            renderer.clear(true, true, true);
            run.render({ A, B: b.texture, p, out: scratch, a: from, b: to, box, t: clock.t });
          });
        });
      },
      // A marked clock read: the stage may yield to the next frame; scene code may not.
      nextFrame: () => new Promise<void>((resolve) => kitFrame(() => resolve())), // motion-kit:clock
      live,
      admitted: () => scheduler.admits("build", v.id),
      done: finish,
    })
      .catch((e: unknown) => {
        if (live()) fail(v, e);
        else console.error(`stage-kit: warm-up of "${v.id}" stopped: ${e instanceof Error ? e.message : String(e)}`);
      })
      .finally(() => {
        scratch.dispose();
        for (const t of sides) t.dispose();
        v.stopWarm = null;
        if (v.gen === gen) v.warm = "done";
      });
  }

  /** The view a `seekScene` draws now and the time its scene draws at; null at any other time. */
  let still: { v: View; t: number } | null = null;

  /** The time (s) the pictures of view `v` are drawn at: the page clock's, but a still's own, and in a film's warm-up the moment of the film. */
  function timeOf(v: View): number {
    if (still?.v === v) return still.t;
    return filmRun !== null && v.el === filmRun.el ? (filmRun.warmAt() ?? clock.t) : clock.t;
  }

  function frameState(v: View, dt: number, grade?: (values: GradeInput) => void, c: BeatClock = v.clock, scene: SceneInstance | null = v.instance): FrameState {
    return {
      t: timeOf(v),
      dt,
      p: c.p,
      beat: c.beat,
      dir: c.dir,
      k: (id) => c.k(id),
      q: frameScale,
      slow: mem.slow,
      reduced,
      get camera() {
        return viewCamera(v, scene);
      },
      grade:
        grade ??
        ((values) => {
          v.grade = mergeGrade(v.grade, values);
        }),
    };
  }

  /**
   * Keeps the word of a view's picture on itself: its scene's last `update` answer, or its hand-off's. `same` or `rest` extend the rest that began at
   * `restSince`; any other answer (or none) ends it. The one place it is written: sleep, the grain, the governor and the gate read it from `mem`.
   */
  function answered(v: View, r: { same?: boolean; rest?: boolean } | null | void): void {
    v.mem.same = !!r && r.same === true;
    v.mem.rest = !!r && r.rest === true;
    v.mem.restSince = v.mem.same || v.mem.rest ? (v.mem.restSince ?? clock.t) : null;
  }

  // ---- hand-offs (the logic is in handoff.ts) ----

  /** The view whose hand-off run the hand-offs are stepping now (they ask `view` first), so `now` can tell the film view's run from another's. */
  let handoffViewId: string | null = null;
  const handoffs = createHandoffs({
    view(id) {
      handoffViewId = id;
      const v = views.get(id);
      // A held or parked view does not run its hand-off: the run waits, and p keeps its value. So does every run while there is no graphics context.
      if ((lost && !replaying) || !v || v.status !== "ready" || v.mode !== "update" || !v.target || !v.cut) return null;
      if (filmRun !== null && v.el === filmRun.el) {
        // The video shows: the film view's run waits, as a held view's does. A warm-up frame lets it run.
        if (filmRun.holds()) return null;
        // The run steps this frame. Its frame counts as drawn once the hand-offs are through and the run is still there (a run whose render
        // threw is dropped), and only on a frame that draws (frameBody, after `handoffs.frame`).
        filmRunAsked = v.id;
      }
      return { target: v.target, box: v.cut.box, stale: v.mem.needsRender || v.blank };
    },
    ctx(id) {
      const v = views.get(id);
      if (!v) throw new Error(`stage: no view "${id}"`);
      return makeCtx(v);
    },
    span(id, phase, main, fn) {
      const v = views.get(id);
      if (!v) throw new Error(`stage: no view "${id}"`);
      return guarded(v, phase, main, fn);
    },
    frameState(id, dt, grade, scene) {
      const v = views.get(id);
      if (!v) throw new Error(`stage: no view "${id}"`);
      return frameState(v, dt, grade, v.clock, scene ?? v.instance);
    },
    free(id, target) {
      views.get(id)?.side.delete(target);
      target.dispose();
    },
    setGrade(id, grade) {
      const v = views.get(id);
      if (v) v.grade = grade;
    },
    advance: (id) => views.get(id)?.clock.advance(),
    answered(id, r) {
      const v = views.get(id);
      if (v) answered(v, r);
    },
    redraw(id) {
      const v = views.get(id);
      if (v) v.mem.needsRender = true;
    },
    draws(id) {
      const v = views.get(id);
      if (!v) return;
      v.lens = [];
      v.mem.needsRender = false;
      v.blank = false;
    },
    shared: (id, scene) => [...views.values()].some((v) => v.id !== id && (v.instance === scene || handoffs.scenes(v.id).includes(scene))),
    now() {
      const v = handoffViewId === null ? undefined : views.get(handoffViewId);
      return v ? timeOf(v) : clock.t;
    },
  });

  // ---- the frame ----

  function tick(now: number): void {
    const real = mem.last === undefined ? 0 : (now - mem.last) / 1000; // motion-kit:clock
    mem.last = now; // motion-kit:clock
    const late = lateBuilds.at(-1);
    if (late && late.ms === null) late.ms = real * 1000;
    // A stall the cap cuts (PlayerHooks.step's gapMs): logged at the page time the frame starts at, so a seek feeds it before that frame's step.
    const gap = noGap || tabHidden() || real <= MAX_DT ? 0 : (real - MAX_DT) * 1000;
    // This frame spans a hidden tab or a lost context: a pause, not a slow frame.
    const spanned = noGap || tabHidden();
    // A frame a hidden tab still runs keeps the mark: the frame after it shows is the one that spans the pause.
    if (!tabHidden()) noGap = false;
    if (gap > 0) note({ t: clock.t, kind: "gap", ms: gap });
    mem.frameGap = gap;
    liveFrames++;
    // Kept for the whole tick: the page may dispose its film from inside one.
    const film = filmRun;
    if (film !== null && film.drives()) {
      // A film's frames: the video shows, or live is on and the watch reads its length (film-run.ts).
      film.tick(now, real, spanned);
      // While the video plays the loop stays awake; once it rests (ended, or parked and paused) the frame's own `quiet` decides, as on a page with no film.
      if (film.state() !== "live" && !film.resting()) mem.quiet = 0;
    } else if (holdLive) heldSteps(Math.min(real, MAX_DT));
    else commit(() => frame(real, true));
    // The frame's own DOM writes (bindings, the canvas's place, React's commit) are not a change from outside: they wake nothing.
    wakeWatch.drop();
  }

  /**
   * The live frame under the `hold` test hook: the whole 1/60 s steps that `real` seconds and what was left over make, each a frame of its own.
   * The first one after the hook came on may be shorter: it brings the clock onto the grid a seek's steps stand on. A screen faster than 60 Hz has
   * frames with no step in them, which run nothing.
   */
  function heldSteps(real: number): void {
    mem.owed += real;
    const short = fedAt(clock.t) - clock.t;
    if (short > GRID_EPS) {
      if (mem.owed < short - GRID_EPS) return;
      mem.owed -= short;
      commit(() => frame(short, true));
    }
    for (; mem.owed >= STEP - GRID_EPS; mem.owed -= STEP) commit(() => frame(STEP, true));
  }

  /** One frame. A seek runs this with a fixed `real` and `draw` false until its last step: the steps update and draw nothing. What the page logs inside it is derived, not an input. */
  function frame(real: number, draw: boolean): void {
    derived++;
    const shown = [...views.values()].some((v) => v.rendered);
    const before = programCount();
    try {
      frameBody(real, draw);
    } finally {
      derived--;
      const n = programCount() - before;
      if (n > 0 && draw && shown && sched && !replaying && filmRun?.warmAt() == null && lateBuilds.length < LATE_KEPT) {
        lateBuilds.push({ t: clock.t, programs: n, views: [...views.values()].filter((v) => ran.has(v.id) || handoffs.owns(v.id)).map((v) => v.id), ms: null });
      }
    }
  }

  function frameBody(real: number, draw: boolean): void {
    orderViews();
    // 1. Advance the page clock.
    const dt = clock.advance(real);
    if (clock.following && clock.t === mem.lastClockT) mem.heldStill += dt;
    mem.lastClockT = clock.t;
    // Under reduced motion the grain and dither seed holds, so a still picture stays still once a beat lands (the grain
    // would otherwise re-randomise every frame under reduced motion). A live frame that finds the page quiet puts it back before the
    // finishing pass (step 8), so a still page keeps one grain, and a frame a wake runs with nothing changed draws the same picture again.
    // A live frame where nothing but ambient motion runs (every view answered `same` or `rest`, `quiet(scrolling, true)`) puts it back too:
    // a slow loop on a still picture keeps one grain, so the still parts do not shimmer. A seek's replay never holds: its seed is the clock's.
    const seedBefore = mem.frameIndex;
    if (!reduced) mem.frameIndex++;
    checkOutside();
    // The governor reads live frames in which a view moves: never a still picture, a seek's fixed steps, a hidden tab, or a page under reduced
    // motion (nothing moves there, so a lower scale protects no motion). Its scale applies from this frame's `fit`, and is 1 while nothing moves.
    const liveFrame = sched && draw && !replaying && !tabHidden() && !reduced && filmRun?.warmAt() == null;
    governor.frame(real * 1000, liveFrame && mem.moved, handoffs.running());
    // The same moving frames, hand-offs counted too. Once it lets go, every view draws again, also one whose scene answers `same`.
    const slow = slowWatch.frame(real * 1000, liveFrame && mem.moved);
    if (mem.slow && !slow) for (const v of views.values()) v.mem.needsRender = true;
    mem.slow = slow;
    fit();
    // 2. Page bindings. A beat clock steps here (a view that updated last frame, and every player), so a binding writes the value
    // the scene reads in step 5. Reduced motion puts every beat clock at its end first.
    // A player whose id a hold names waits (a section's hand while the film runs); one no hold names steps as before.
    const gapMs = mem.frameGap;
    mem.frameGap = 0;
    for (const [id, pc] of players) {
      if (!tabHidden() && !scheduler.isHeld(id)) {
        pc.step(dt);
        playerHooks.get(id)?.step?.(dt, gapMs);
      }
      if (reduced) pc.settle();
    }
    // A view steps here only when the scheduler would let it update. The decision is provisional: it uses THIS frame's conditions and
    // flags (hidden tab, holds, user flags, reduced, the far set) and LAST frame's boxes (`drawn`). Step 4 stays authoritative. A
    // change that only a box makes (a view scrolling on or off screen) costs one frame: the view then steps in step 5 (late) or not at all.
    const lastVisible = new Set<string>();
    for (const v of views.values()) if (v.mem.drawn) lastVisible.add(v.id);
    const provisional = new Map<string, string>();
    // The far set is a guess too: last frame's boxes moved by the scroll since, so a view flung far by a fast scroll parks before it steps.
    const guessFar = new Set<string>();
    const scrolled = typeof window !== "undefined" ? window.scrollY - mem.scrollAt : 0;
    if (sched) {
      for (const v of views.values()) {
        if (v.mem.box && isFar({ ...v.mem.box, y: v.mem.box.y - scrolled }, win.h, bandMargin())) guessFar.add(v.id);
      }
    }
    for (const d of scheduler.frame({ visible: lastVisible, far: guessFar, hidden: tabHidden(), order: [...views.keys()] })) provisional.set(d.id, d.mode);
    for (const v of views.values()) {
      // `v.target` says nothing here: a view let go from a hold may have none on a fresh page and one after a seek, and must step the same in both.
      v.mem.stepped = v.status === "ready" && provisional.get(v.id) === "update";
      if (v.mem.stepped) v.clock.step(dt);
      if (reduced) v.clock.settle();
    }
    bindings.run((owner) => views.get(owner)?.clock ?? players.get(owner));
    // The page's CSS transitions and animations under a bound element run on the page clock, in live frames and replay steps alike.
    pageAnims.run(bindings.clocked(), clock.t);

    // 3. Read every view's box and styles, after the page's writes.
    const visible = new Set<string>();
    const far = new Set<string>();
    mem.scrollAt = typeof window !== "undefined" ? window.scrollY : 0;
    const readX = typeof window !== "undefined" ? window.scrollX : 0;
    // The page is scrolling while a frame reads a new scroll position, and for SCROLL_SETTLE after the last one that did (step 5's margin draws).
    const settleT = clock.t + mem.heldStill;
    if (readX !== mem.readAt.x || mem.scrollAt !== mem.readAt.y) mem.scrolledAt = settleT;
    const scrolling = settleT - mem.scrolledAt <= SCROLL_SETTLE;
    mem.readAt = { x: readX, y: mem.scrollAt };
    // The shell's reach, read in the same layout as the boxes: the root's box, at least the root's client area. Each view's seen box adds to it
    // below. The client area, not `win`: `win.h` may be `innerHeight`, which a scrollbar makes taller than the page can scroll.
    const de = document.documentElement;
    const root = de.getBoundingClientRect();
    reach = { w: Math.max(de.clientWidth, root.right + mem.readAt.x), h: Math.max(de.clientHeight, root.bottom + mem.readAt.y) };
    /** The window and the margin above and below it, in window coordinates: what the canvas draws. */
    const reachM = bandMargin();
    const band = { x: 0, y: -reachM, w: win.w, h: win.h + 2 * reachM };
    warmOwed = false;
    for (const v of [...views.values()]) {
      const cut = readCutout(v.el);
      if (!cut) {
        disposeView(v);
        continue;
      }
      v.cut = cut;
      v.mem.box = cut.box;
      const seen = cut.clip ? intersect(cut.box, cut.clip) : cut.box;
      // A view's seen box lies inside the page's scroll size (the placeholder and its clips take part in it), so the shell may reach it.
      // A view under a `position: fixed` ancestor moves with the window and takes no part in the page's scroll size: it is left out.
      if (!cut.hidden && !cut.fixed && seen.w > 0 && seen.h > 0) {
        reach.w = Math.max(reach.w, seen.x + seen.w + mem.readAt.x);
        reach.h = Math.max(reach.h, seen.y + seen.h + mem.readAt.y);
      }
      v.mem.drawn = !cut.hidden && area(intersect(seen, band)) > 0;
      v.mem.inWindow = !cut.hidden && area(intersect(seen, { x: 0, y: 0, w: win.w, h: win.h })) > 0;
      scheduler.setOn(v.id, v.mem.drawn);
      if (v.mem.drawn) visible.add(v.id);
      if (!(cut.box.w > 0 && cut.box.h > 0)) freeMainTarget(v);
      if (sched) {
        // More than two screens away: parked. Within one screen: warmed, when the scheduler admits a build for it.
        if ((v.mem.drawn || (handoffs.owns(v.id) && !v.arriving)) && v.stopWarm) v.stopWarm();
        // Far and near are measured from the drawn band, the same band `drawn` uses, so a drawn view is never far.
        if (isFar(cut.box, win.h, reachM)) far.add(v.id);
        else if (isNear(cut.box, win.h, reachM)) {
          maybeWarm(v);
          if (warmable(v)) warmOwed = true;
        }
      }
    }

    // 4. Run the scheduler.
    const hiddenTab = tabHidden();
    const out = scheduler.frame({ visible, far, hidden: hiddenTab, order: [...views.keys()] });
    for (const d of out) decisions.set(d.id, d);

    // 5. Update the scenes it allows, and render each one that needs it (step 6) in the same guarded span.
    ran.clear();
    for (const d of out) {
      const v = views.get(d.id);
      if (!v || v.status === "failed") continue;
      v.mode = d.mode;
      if (d.mode === "park") {
        park(v);
        continue;
      }
      // A held view keeps its last image: its target is not touched, and the composite
      // scales that image into the new box. The target is resized at its next update.
      if (d.mode === "hold" || !v.instance || !v.cut) continue;
      try {
        ensureTarget(v, v.cut.box);
        if (!v.target) continue;
        if (!v.mem.stepped) v.clock.step(dt);
        if (reduced) v.clock.settle();
        // A film's video shows: the scene is held, neither updated nor drawn (its target is made, for the swap).
        if (filmRun !== null && v.el === filmRun.el && filmRun.holds()) continue;
        if (draw) momentsFirst(v);
        // A hand-off run owns this view's picture and steps the scenes itself: the host scene neither updates nor draws.
        if (handoffs.owns(v.id)) {
          v.rendered = true;
          continue;
        }
        const s = frameState(v, dt);
        const inst = v.instance;
        const target = v.target;
        const box = v.cut.box;
        // A view's resize, update and render are one guarded span: a scene may set state in update for its own
        // render, and resize may call a banned method (a ported scene did). The phase recorded is "render"
        // once render has begun, else "update".
        let phase: Phase = "update";
        guarded(v, () => phase, target, () => {
          if (!v.sized || v.sized.w !== box.w || v.sized.h !== box.h) {
            v.sized = { w: box.w, h: box.h };
            inst.resize?.(box);
          }
          ran.add(v.id);
          const r = inst.update(s);
          answered(v, r);
          // A hidden step of a seek: the scene has its update, and the last step draws.
          if (!draw) {
            v.mem.needsRender = true;
            return;
          }
          if (r !== undefined && r !== null && r.same === true && !v.mem.needsRender) return;
          // A view in the margin band only is seen only in the frames a scroll brings it in before the stage draws again. It updates
          // as before (its clocks and the page they drive run on). While the page scrolls it draws every frame, so the margin a scroll brings in
          // is live; while the page is still it keeps the last picture its target holds, and draws again in the frame that reads it in the window
          // or the first frame of the next scroll. Only the scroll-lag frames before that first frame show the kept picture (a deliberate
          // choice: draw only while scrolling). A target with no picture draws at once, so the margin never
          // shows an empty box. A seek's draw (`seekTo`, `seekScene`, `handoffStill`: `replaying`) always draws, so the margin after a seek shows
          // the seeked moment, a function of the seek's arguments, never a picture from before it. Drawing it every frame was a cause of slowdown: a view in the margin band drew and
          // uploaded its textures every frame, off screen.
          if (!v.mem.inWindow && !v.blank && !scrolling && !replaying) {
            v.mem.needsRender = true;
            return;
          }
          // 6. Render into the view's own target, stencil cleared first.
          phase = "render";
          v.lens = [];
          renderer.setRenderTarget(target);
          renderer.setClearColor(0x000000, 0);
          renderer.clear(true, true, true);
          inst.render(target, s);
          if (v.guests.length > 0) drawGuests(v, target);
          v.mem.needsRender = false;
          v.blank = false;
          v.rendered = true;
          if (filmRun !== null && v.el === filmRun.el) filmDrew = true;
        });
      } catch (e) {
        fail(v, e);
      }
    }

    // 6b. Hand-offs: both sides step and draw, then the hand-off draws over the view's own picture.
    // The page clock's dt drives p, so a resize or a slow frame never skips or resets it.
    filmRunAsked = null;
    handoffs.frame(dt, reduced, draw);
    if (filmRunAsked !== null && draw && handoffs.owns(filmRunAsked)) filmDrew = true;
    filmRunAsked = null;
    trackBeats();
    // A view moved this frame: its scene ran in the window and answered neither `same` nor `rest`, or a hand-off is running (one that waits for its
    // view is not). The next frame's `fit` governor reads it.
    if (draw) {
      mem.moved = handoffs.running();
      for (const v of views.values()) if (!mem.moved && (ran.has(v.id) || handoffs.stepped(v.id)) && v.mem.inWindow && v.target && v.mem.restSince === null) mem.moved = true;
    }
    // A film whose video rests draws nothing of its own (`draw` false with no other view), and its page is as still as a quiet one.
    const quietNow = (draw || filmRests()) && !replaying && quiet(scrolling);
    mem.quiet = quietNow ? mem.quiet + 1 : 0;
    // The grain holds on a quiet frame, and on a live frame where only ambient motion runs. Only quiet frames let the loop sleep.
    const holdSeed = quietNow || (draw && !replaying && quiet(scrolling, true));
    if (!draw) return;

    // The canvas moves to the window's place for the scroll step 3 read, so the frame drawn below lands where the boxes were read.
    place();

    // 7. Composite each visible view's target into the frame target. Boxes go in canvas coordinates (`toCanvas`).
    const ft = frameTarget;
    if (!ft) return;
    renderer.setRenderTarget(ft);
    renderer.setClearColor(0x000000, 0);
    renderer.clear(true, false, false);
    const items: CompositeItem[] = [];
    const finished: FinishView[] = [];
    for (const v of views.values()) {
      if (!v.mem.drawn || !v.target || !v.cut || v.status !== "ready") continue;
      const cut = cutToCanvas(v.cut);
      items.push({
        texture: v.target.texture,
        box: cut.box,
        opacity: cut.opacity,
        radius: cut.radius,
        clip: cut.clip,
        edges: v.edges,
      });
      finished.push({ cutout: cut, grade: v.grade, finish: v.finish, depth: grainDepthOf(v) });
    }
    compositor.draw(renderer, ft, items, grid.css);

    // 8. The finishing pass: bloom, the grade, grain and dither, the sRGB encode. With 8-bit targets the targets
    // are SRGB8_ALPHA8 (see makeTarget): scenes still write linear, the hardware encodes on store and
    // decodes on sample, so compositing stays linear, the pass encodes once, and no bloom runs.
    if (holdSeed) mem.frameIndex = seedBefore;
    finish.run(ft, finished, !caps.float, mem.frameIndex);
  }

  /**
   * True when nothing can change the picture without an input: every view's scene answered `same` (or the view is held, parked, or has an empty box),
   * every beat clock and page player is still (a player with a `step` hook also answers `rest()` true), no hand-off is running, no
   * page animation runs on the page clock, nothing is pending, no warm-up runs or is owed, the page is not scrolling, and no animation on the
   * document's own clock moves a placeholder (`movingOver`). After `QUIET_FRAMES` live frames in a row that find this, the loop sleeps.
   * `ambient`: the same test, except that a view whose scene answered `rest` passes too, unless its def asks for live grain
   * (`restGrain: "live"`). It decides only whether the grain and dither seed holds, never whether the loop sleeps.
   */
  function quiet(scrolling: boolean, ambient = false): boolean {
    // A film whose video rests leaves its view out: held, it changes nothing (`filmRests`), and its run waits as a held view's does.
    const filmEl = filmRests() ? filmRun!.el : null;
    if (lost || halted || scrolling || warmOwed || pendingWork.count() > 0 || pageAnims.count() > 0 || handoffs.running()) return false;
    // The frame was drawn at a move's scale, or with `s.slow`: one more draws the still picture at full quality.
    if (frameScale !== 1 || mem.slow) return false;
    for (const [id, pc] of players) {
      if (scheduler.isHeld(id)) continue;
      if (!pc.still) return false;
      const hk = playerHooks.get(id);
      if (hk?.step && hk.rest?.() !== true) return false;
    }
    const els: Element[] = [];
    for (const v of views.values()) {
      if (v.status === "failed") continue;
      els.push(v.el);
      if (v.el === filmEl) continue;
      if (v.status !== "ready" || !v.instance || v.warm === "running") return false;
      const mode = decisions.get(v.id)?.mode;
      // A held or parked view's clock does not step: a flag or a scroll that lets it go wakes the stage.
      if (mode === "park" || mode === "hold") continue;
      if (!v.clock.still) return false;
      if (!v.target) {
        if (v.mem.box && v.mem.box.w > 0 && v.mem.box.h > 0) return false;
        continue;
      }
      if (handoffs.owns(v.id)) {
        // The run has ended (none is running, above) and draws one side alone: that side's answer is the view's.
        if (!holds(v, ambient)) return false;
        continue;
      }
      if (!ran.has(v.id)) return false;
      if (!holds(v, ambient)) return false;
      // A view in the margin band keeps `needsRender` until a scroll brings it in, and a scroll wakes the stage.
      if (v.mem.needsRender && v.mem.inWindow) return false;
    }
    return !movingOver(els);
  }

  /** The view's picture holds still by its own word, or (`ambient`) only a slow motion on its clock is left that does not ask for live grain. */
  const holds = (v: View, ambient: boolean): boolean => v.mem.same || (ambient && v.mem.rest && v.def.restGrain !== "live");

  function loop(now: number): void {
    raf = 0;
    if (halted || disposed || asleep) return;
    let sleep = false;
    try {
      if (lost) return;
      if (holdLive) {
        // The gate feeds a log: the clock holds while work is pending, and the frame after starts again with no time in it.
        if (pendingWork.count() > 0) {
          pendingWork.held();
          mem.last = undefined;
          return;
        }
      }
      tick(now);
      sleep = mem.quiet >= QUIET_FRAMES;
    } finally {
      // The next frame is asked for after this one, so a frame that finds the page quiet asks for none.
      if (!halted && !disposed) {
        if (sleep) {
          asleep = true;
          idleFrom = tabHidden() ? null : (mem.last ?? now);
        } else raf = kitFrame(loop); // motion-kit:clock
      }
    }
  }

  // ---- context loss ----

  const contextSubs = new Set<(lost: boolean) => void>();
  const tellContext = (on: boolean): void => {
    for (const fn of [...contextSubs]) {
      try {
        fn(on);
      } catch (err) {
        console.error(`stage-kit: a context listener threw: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  };

  const onLost = (e: Event): void => {
    e.preventDefault();
    lost = true;
    // The first frame after a restore spans the loss: no gap.
    noGap = true;
    // No frame steps the page's CSS now: hand it back to the document timeline, so it never freezes mid-fade. The first frame after a restore adopts it again.
    pageAnims.release();
    // A loss no span saw is the system's, not a scene's: take the transition so no later check records it.
    bans.noteLost();
    lensTimer.lost();
    tellContext(true);
  };

  const onRestored = (): void => {
    // A leak since the last frame must not become the new baseline.
    checkOutside();
    bans.resetLost();
    frameTarget?.dispose();
    frameTarget = null;
    finish.dispose();
    finish = createFinish(renderer, { float: caps.float });
    lost = false;
    momentsDrawn = new WeakMap();
    fit();
    baseline = snapshotRenderer(renderer);
    // A scene a hand-off moves between is kept, not built again: the run holds it, and so may its other side (a room that shows the next place
    // through its window). three.js sends its geometry and pictures to the card again at its next draw.
    const sides = new Set([...views.keys()].flatMap((id) => handoffs.scenes(id)));
    for (const v of views.values()) {
      // What a view drew behind its film's video nobody has seen.
      if (!v.rendered || (filmRun !== null && v.el === filmRun.el && filmRun.state() === "video")) continue;
      for (const sc of [v.instance, ...handoffs.scenes(v.id)]) if (sc && sides.has(sc)) playsOn.add(sc);
    }
    for (const v of views.values()) {
      const kept = v.instance !== null && sides.has(v.instance) ? v.instance : null;
      // The targets of a kept scene and of a run are filled again as they are, so the view keeps them on its list and frees them when it goes.
      freeTargets(v, kept !== null || handoffs.owns(v.id));
      // The guests' GPU objects went with the context: each makes its painter again at its next draw.
      for (const g of v.guests) g.painter = null;
      v.parked = false;
      if (kept) {
        // A warm-up under way ends, and puts the scene back at its start: its programs went too. The view warms again, unless its scene plays on.
        v.stopWarm?.();
        if (v.status === "failed") continue;
        v.gen++;
        adopt(v, kept, true);
        continue;
      }
      try {
        if (v.instance) disposeInstance(v, v.instance);
      } catch {
        // The old instance's GPU objects are gone with the context.
      }
      v.instance = null;
      if (v.status !== "failed") build(v);
    }
    tellContext(false);
    rouse();
  };

  canvas.addEventListener("webglcontextlost", onLost);
  // A hidden tab draws no frames, so the first frame back spans the pause: no gap (PlayerHooks.step).
  // A sleeping stage counts no hidden time on its clock: it catches up as the tab hides, and counts again from when it shows.
  const onVisibility = (): void => {
    if (document.hidden) {
      noGap = true;
      if (asleep) {
        catchUp();
        idleFrom = null;
      }
    } else {
      if (asleep && idleFrom === null) idleFrom = wallNow();
      rouse();
    }
  };
  document.addEventListener("visibilitychange", onVisibility);
  canvas.addEventListener("webglcontextrestored", onRestored);

  fit();
  // Under ?seek the page starts no live loop: motion-kit's `__seek` is the only clock.
  const wakeWatch = watchWake(rouse, (n) => shell.contains(n));
  const offSchedWatch = scheduler.onChange?.(rouse) ?? ((): void => undefined);
  if (!flags.seek) raf = kitFrame(loop); // motion-kit:clock

  // ---- seek and the test hooks ----

  /** Calls the view's scene `pointer`, in a guarded span. Null while the scene is not ready. */
  function deliverPointer(v: View, e: StagePointer): { capture?: boolean; cursor?: string } | void | null {
    const inst = v.instance;
    if (!inst?.pointer || v.status !== "ready") return null;
    try {
      return guarded(v, "update", null, () => inst.pointer?.(e, frameState(v, 0)));
    } catch (err) {
      fail(v, err);
      return null;
    }
  }

  /** Notes the time each beat started: after every frame, and once at a reset. */
  function trackBeats(): void {
    const ms = clock.t * 1000;
    const each = (owner: string, c: BeatClock, sheet: CueSheet): void => {
      if (lastBeat.get(owner) === c.beat) return;
      lastBeat.set(owner, c.beat);
      const b = sheet.beats[c.beat];
      if (b) beatStarts[`${owner}.${b.id}`] = ms;
    };
    for (const v of views.values()) each(v.id, v.clock, v.def.sheet);
    for (const [id, pc] of players) each(id, pc, playerSheets.get(id) as CueSheet);
  }

  /** Forgets the beat times of a view or a player that is gone: the next one under its id starts its own. */
  function forgetBeats(owner: string, sheet: CueSheet): void {
    lastBeat.delete(owner);
    for (const b of sheet.beats) delete beatStarts[`${owner}.${b.id}`];
  }

  function halt(): void {
    halted = true;
    cancelAnimationFrame(raf);
    // A warm-up that finds the loop halted puts its scene back to its start, a frame later. It must do so now, before anything is put at its moment.
    for (const v of views.values()) v.stopWarm?.();
  }

  // Each part of a replay runs inside `commit`, as a live frame does, so what React renders from it lands in that step (StageOptions.commit).
  const seekHost: SeekHost = {
    reset: resetForSeek,
    deliver: (e) => commit(() => deliverReplayed(e)),
    step: (dt, draw) => commit(() => frame(dt, draw)),
    held: () => {
      const gen = seekGen;
      const wait = pendingWork.drain();
      if (!wait) return null;
      // While the replay holds, the page's observers run (an IntersectionObserver, a resize): they must see the window where the seek will end,
      // never a scroll position the replay is only passing through (its reset puts it at the top), or a decision made from that passing state
      // (a film "seen" at the top holding a heavy view) freezes into the seek's last frame. The replay's own position comes back after the hold.
      const at = window.scrollY;
      if (seekEndY !== at) window.scrollTo({ top: seekEndY, behavior: "instant" });
      return wait.then(() => {
        if (gen === seekGen && window.scrollY !== at) window.scrollTo({ top: at, behavior: "instant" });
        return gen === seekGen && !disposed;
      });
    },
  };

  function resetForSeek(): void {
    halt();
    // Page flags first: their listeners close what an earlier run opened (a landing player, the open DOM state) before the clocks go back.
    // React commits the close inside `commit`, so the reset below also cancels the transitions that commit starts.
    commit(() => {
      for (const name of inputFlags) if (flagStart.has(name)) applyFlag(name, flagStart.get(name) as boolean);
      for (const name of inputValues) if (valueStart.has(name)) applyValue(name, valueStart.get(name));
    });
    // Then the page's CSS under the bound elements: the transitions that reset made, and those an earlier run started, go; the replay makes them again.
    pageAnims.reset(bindings.clocked());
    clock.set(0);
    // What a frame remembers of the one before goes back as a whole: a seek's first step then reads nothing live play left, whatever a frame
    // comes to remember. The replay starts at the top of the page (below), where the fresh memory reads its scroll.
    mem = freshFrameMemory(0);
    for (const v of views.values()) {
      v.clock.reset();
      // The scene puts its own state back (a pointer dot, an integrator); the stage puts back what it holds for the scene. A scene still being made has
      // no state yet, and its `create` may be drawing from the stream now.
      if (v.status !== "loading") {
        try {
          toStart(v);
        } catch (err) {
          fail(v, err);
        }
      }
      releasePointers(v.el);
      v.mem = freshViewMemory();
    }
    for (const pc of players.values()) pc.reset();
    // A player's own state goes back with its clock, inside `commit` (its React state resets in the seek's reset).
    for (const h of [...playerHooks.values()]) if (h.reset) commit(() => h.reset?.());
    handoffs.reset();
    // A side's own `reset` may have drawn numbers from the stream of its view: the first update draws the first ones.
    for (const v of views.values()) if (v.status !== "loading") v.rng = createRandom(seedOf(v.id));
    for (const k of Object.keys(beatStarts)) delete beatStarts[k];
    lastBeat.clear();
    inputLog.clear();
    scrollSeen = 0;
    if (window.scrollY !== 0) window.scrollTo({ top: 0, behavior: "instant" });
    trackBeats();
  }

  function deliverReplayed(e: InputEvent): void {
    if ("view" in e) {
      const v = views.get(e.view);
      if (v) deliverPointer(v, e.e);
    } else if (e.kind === "scroll") {
      scrollSeen = e.y;
      window.scrollTo({ top: e.y, behavior: "instant" });
    } else if (e.kind === "flag") {
      applyFlag(e.name, e.v);
    } else if (e.kind === "value") {
      applyValue(e.name, e.value);
    } else if (e.kind === "gap") {
      // Heard by the players in the next step, the frame the live loop cut.
      mem.frameGap += e.ms;
    } else {
      const c = views.get(e.owner)?.clock ?? players.get(e.owner);
      if (c && e.kind === "go") c.go(e.beat);
      else if (c) (e.kind === "step" ? c.advance : e.kind === "back" ? c.back : c.input).call(c);
    }
    inputLog.push(e);
  }

  /** Replays the page to `ms` with `log` (default: the events recorded or loaded now), then draws once. The live loop stays halted. */
  function seekTo(ms: number, log?: readonly InputEvent[]): Promise<void> {
    return replayTo(ms, log, undefined);
  }

  /**
   * `seekTo` that goes on from where the last seek or step left the page, so it runs only the steps since (`seek`'s `from`). It draws the frame a
   * seek to `ms` draws. Rejects with a RangeError for a time behind the page. With nothing to go on from (a first call, a step that was not a whole
   * 1/60 s one, a still or a fed event since), it replays from 0, which gives the same frame.
   */
  function stepTo(ms: number): Promise<void> {
    if (disposed) return Promise.resolve();
    if (stepped && ms < stepped.ms - 1e-6) return Promise.reject(new RangeError(`stepTo: ${ms} ms is behind the page, which stands at ${stepped.ms} ms`));
    return replayTo(ms, undefined, stepped?.steps ?? undefined);
  }

  function replayTo(ms: number, log: readonly InputEvent[] | undefined, from: number | undefined): Promise<void> {
    if (disposed) return Promise.resolve();
    const events = [...(log ?? source.events())];
    const gen = ++seekGen;
    // Where the seek leaves the window: the last scroll the replay feeds, by the replay's own rule (a seek starts at the top).
    seekEndY = seekEndScroll(ms, events);
    stepped = null;
    replaying = true;
    let held: void | Promise<void>;
    try {
      held = seek(seekHost, ms, events, from);
    } catch (e) {
      replaying = false;
      throw e;
    }
    if (!held) {
      replaying = false;
      stepped = { ms, steps: gridSteps(ms) };
      return Promise.resolve();
    }
    // Held at the barrier: the replay goes on in later tasks, still a replay (nothing it does is logged), until it draws or a later seek overtakes it.
    return held.finally(() => {
      if (gen !== seekGen) return;
      replaying = false;
      stepped = { ms, steps: gridSteps(ms) };
    });
  }

  /** Plays events into the live page now, stamped with the page clock of this moment. They are logged like the viewer's own. */
  function feed(events: InputEvent[]): void {
    stepped = null;
    for (const e of events) {
      if ("view" in e) {
        const v = views.get(e.view);
        if (!v) continue;
        note({ ...e, t: clock.t });
        deliverPointer(v, e.e);
      } else if (e.kind === "scroll") {
        window.scrollTo({ top: e.y, behavior: "instant" });
      } else if (e.kind === "flag") {
        setPageFlag(e.name, e.v);
      } else if (e.kind === "value") {
        setPageValue(e.name, e.value);
      } else if (e.kind === "gap") {
        // A logged gap measured another run's frames; this live page measures and logs its own.
        continue;
      } else {
        const c = views.get(e.owner)?.clock ?? players.get(e.owner);
        if (!c) continue;
        note({ ...e, t: clock.t });
        if (e.kind === "go") c.go(e.beat);
        else (e.kind === "step" ? c.advance : e.kind === "back" ? c.back : c.input).call(c);
      }
    }
  }

  /**
   * Puts one view at beat `beat`, `t` seconds in, and draws once. The page clock and the other views stay as they are. The scene starts from its start
   * (`toStart`) and gets one update at the time `t`, so its picture is a function of the arguments, however long the page ran before: a recorded clip
   * is the same on every run. A scene that adds something up from update to update shows its first step. A hand-off in the view is not moved: while
   * one owns the picture, the picture also depends on where the run stands.
   */
  function seekScene(id: string, beat: number, t: number): void {
    const v = views.get(id);
    if (!v) throw new Error(`stage: no view "${id}"`);
    // A seek that waits at the barrier is overtaken: it must not go on and draw over this picture.
    seekGen++;
    stepped = null;
    halt();
    placeBeat(v.clock, beat, t);
    if (v.status !== "loading") {
      try {
        toStart(v);
      } catch (err) {
        fail(v, err);
      }
    }
    v.mem.needsRender = true;
    trackBeats();
    // The grain and the dither are seeded by the frame index: the one a 60 Hz run would draw `t` with.
    mem.frameIndex = Math.round(t / STEP) - 1;
    still = { v, t };
    replaying = true;
    try {
      frame(0, true);
    } finally {
      replaying = false;
      still = null;
    }
  }

  /**
   * Test hook: halts the live loop, holds hand-off `id` at `p`, draws one frame with `solo` copied through, and leaves the hand-off held. The grain
   * index is seeded from the run's own progress (`round(u * dur / STEP) - 1`, then `frame` adds one), so the picture is a function of the arguments.
   */
  function handoffStill(id: string, p: number, reverse: boolean, solo: 0 | 1 | null): boolean {
    const run = handoffs.state().find((h) => h.id === id);
    if (!run) return false;
    // As in `seekScene`: a seek that waits is overtaken.
    seekGen++;
    stepped = null;
    halt();
    handoffs.pin(id, p, reverse);
    handoffs.solo(id, solo);
    mem.frameIndex = Math.round((p * run.dur) / STEP) - 1;
    replaying = true;
    try {
      frame(0, true);
    } finally {
      replaying = false;
    }
    return true;
  }

  /** What motion-kit's gate reads under ?seek (see `SeekState`). */
  function seekState(): SeekState {
    const out: SeekState = { values: {}, events: { ...beatStarts }, units: {}, objects: {} };
    const owners: [string, BeatClock, CueSheet][] = orderedViews().map((v) => [v.id, v.clock, v.def.sheet]);
    for (const [id, pc] of players) owners.push([id, pc, playerSheets.get(id) as CueSheet]);
    for (const [id, c, sheet] of owners) {
      const moves: string[] = [];
      for (const b of sheet.beats) {
        for (const cue of b.cues) {
          const key = `${id}.${cue.id}`;
          out.values[key] = c.k(cue.id);
          out.units[key] = "ratio";
          moves.push(key);
        }
      }
      const v = views.get(id);
      // A view is an object: its box in the frame just drawn. A view not on screen reports a box of 1 by 1.
      if (v) {
        const b = v.mem.box;
        out.objects[id] = { box: b && v.mem.drawn ? [b.x, b.y, Math.max(1, b.w), Math.max(1, b.h)] : [b?.x ?? 0, b?.y ?? 0, 1, 1], moves };
      }
    }
    return out;
  }

  /** The scroll position goes into the log, once per change. */
  const onScroll = (): void => {
    if (replaying || window.scrollY === scrollSeen) return;
    scrollSeen = window.scrollY;
    note({ t: clock.t, kind: "scroll", y: scrollSeen });
  };
  if (flags.stageTest) window.addEventListener("scroll", onScroll, { passive: true });

  const sampler = createSampler(() => ({ dpr: ratio, scale: frameScale }));
  const uninstallHooks = installHooks(
    {
      probe: sampler,
      seek: seekTo,
      stepTo,
      programs: () => renderer.info.programs?.length ?? 0,
      film: () => filmRun?.state() ?? "off",
      seekScene,
      handoff: (id, p, reverse) => {
        stepped = null;
        rouse();
        return handoffs.pin(id, p, reverse);
      },
      input: (events) => {
        stepped = null;
        inputLog.load(events);
        source.load(events);
        for (const e of events) if ("kind" in e && e.kind === "flag") inputFlags.add(e.name);
        for (const e of events) if ("kind" in e && e.kind === "value") inputValues.add(e.name);
      },
      feed: (events) => {
        rouse();
        feed(events);
      },
      hold: (on: boolean) => {
        rouse();
        holdLive = on;
        mem.owed = 0;
      },
      log: () => inputLog.events(),
      frames: () => liveFrames,
      seekState,
      inScene: () => spanView,
      element: (id) => views.get(id)?.el ?? null,
      handoffStill,
      lensTiming: lensTimer.on,
      lensTimes: lensTimer.times,
      bound: () => bindings.elements(),
      clocked: () => bindings.clocked(),
      target: (id) => {
        const t = views.get(id)?.target;
        return t ? readTarget(renderer, t, t.texture.type === THREE.HalfFloatType) : null;
      },
      state: () => (catchUp(), {
        t: clock.t,
        /** The loop sleeps: the last live frames found the page quiet. */
        asleep,
        // No run moves while the context is lost, whatever the last frame before it said.
        handoffs: handoffs.state().map((h) => ({ ...h, running: h.running && !lost })),
        hygiene: hygiene.map((e) => ({ view: e.view, phase: e.phase, keys: [...e.keys] })),
        reduced,
        /** The pending barrier: works not settled now (`count`, `labels`) and works dropped as late. */
        pending: { count: pendingWork.count(), labels: pendingWork.labels(), late: pendingWork.late() },
        /** How many of the page's CSS transitions and animations run on the page clock now. */
        pageAnimations: pageAnims.count(),
        caps: { float: caps.float, samples: caps.samples },
        bloomRuns: finish.bloomRuns,
        /** The grain and dither seed the last finishing pass used (the frame index): it holds while the picture holds still or only ambient motion runs. */
        grainSeed: mem.frameIndex,
        /** The renderer's own program count, for tests of warm-up. */
        programs: renderer.info.programs?.length ?? 0,
        /**
         * Programs built in a live frame after a picture had shown: when (page time, s), how many, in which views, and how long that frame took (ms;
         * null until the next frame). Each is a stall a warm moment would have saved. Always empty under `?headless` and `?seek`, where nothing warms.
         */
        lateBuilds: lateBuilds.map((b) => ({ ...b })),
        sched: { on: sched, q: frameScale },
        /** What scenes read as `s.slow` in the last frame. */
        slow: mem.slow,
        /** The scheduler's rules and live inputs, and each participant's decision in the last frame: the gate's `scheduler` check reads them. */
        scheduler: { ...scheduler.inspect(), decisions: [...decisions.values()].map((d) => ({ id: d.id, mode: d.mode })), ran: [...ran] },
        /** The sheets of the page players, for the gate's `cue-source`. */
        players: [...playerSheets.values()],
        frame: frameTarget ? { w: frameTarget.width, h: frameTarget.height } : null,
        canvas: { w: canvas.width, h: canvas.height },
        /** The margin in force, CSS px: the canvas draws this far above and below the window. */
        margin,
        /** The page time of the last frame that read a new scroll position (the margin draws follow it), or null before any. */
        scrolledAt: Number.isFinite(mem.scrolledAt) ? mem.scrolledAt : null,
        views: orderedViews().map((v) => ({
          id: v.id,
          scene: v.def.id,
          beat: v.clock.beat,
          drives: v.def.sheet.beats.map((b) => b.drive),
          sheet: v.def.sheet,
          cost: v.def.cost,
          /** The points the scene declares a light at (fractions of the box), for the gate's `hdr-headroom`. */
          lights: v.def.lights ?? [],
          drawn: v.mem.drawn,
          p: [...v.clock.p],
          /** The page time the scene's unbroken run of `same` or `rest` answers began, or null (a scene that answered otherwise in its last update). */
          restSince: v.mem.restSince,
          /** The scene's last update answered `same`. */
          same: v.mem.same,
          /** The view's beat clock is still: a step of any length changes nothing (`BeatClock.still`). */
          still: v.clock.still,
          box: v.mem.box,
          /** The opacity, radius and clip composited this frame, for the gate's `swim`. */
          cut: v.cut ? { opacity: v.cut.opacity, radius: v.cut.radius, clip: v.cut.clip } : null,
          mode: v.mode,
          /** The render scale this view's target is sized for (the governor's). */
          q: frameScale,
          parked: v.parked,
          warm: v.warm,
          moments: v.moments,
          target: v.target ? { w: v.target.width, h: v.target.height } : null,
          /** The view target's format: half-float or 8-bit, its multisampling and whether it has a depth buffer (`SceneDef.resample`). */
          format: v.target ? { float: v.target.texture.type === THREE.HalfFloatType, samples: v.target.samples, depth: v.target.depthBuffer } : null,
          side: v.side.size,
          /** What each lens (`createLens`) of the view's last drawn picture reported, for the gate's focus check. Empty with no lens. */
          lens: [...(v.lens ?? [])],
          grade: v.grade,
          finish: v.finish,
        })),
        /** Each page player's clock is still, and its hooks let the stage sleep (no `step` hook, or `rest()` true). Held players count as still. */
        playersStill: [...players].map(([id, pc]) => {
          const hk = playerHooks.get(id);
          return scheduler.isHeld(id) || (pc.still && (!hk?.step || hk.rest?.() === true));
        }),
        actors: scheduler
          .inspect()
          .participants.filter((p) => p.kind === "actor")
          .map(({ id, on }) => ({ id, on, allowed: decisions.get(id)?.mode === "update" })),
      }),
    },
    flags,
    window,
  );

  return {
    view(el, def, vopts) {
      if (views.has(def.id) || players.has(def.id)) throw new Error(`stage: "${def.id}" is already a view or a player`);
      if (def.grainDepth !== undefined) checkGrainDepth(def.grainDepth, def.id);
      const clockForView = createBeatClock(def.sheet);
      const v: View = {
        id: def.id,
        el,
        def,
        edges: vopts?.edges ?? def.edges ?? {},
        clock: clockForView,
        navClock: logNavigation(clockForView, def.id, note, () => clock.t, rouse),
        rng: createRandom(seedOf(def.id)),
        status: "loading",
        gen: 0,
        disposed: false,
        instance: null,
        target: null,
        side: new Set(),
        cut: null,
        mem: freshViewMemory(),
        blank: true,
        mode: "hold",
        offResize: () => undefined,
        parked: false,
        sized: null,
        main: null,
        grade: mergeGrade(DEFAULT_GRADE, {}),
        finish: def.finish ?? "film",
        warm: "none",
        moments: "owed",
        stopWarm: null,
        arriving: vopts?.arriving ?? null,
        rendered: false,
        offPointer: () => undefined,
        offSolo: solo === def.id ? enterSolo(el) : null,
        guests: [],
        layer: null,
        lens: null,
      };
      scheduler.register({ id: def.id, cost: def.cost, priority: def.priority ?? 0, kind: "view" });
      views.set(def.id, v);
      orderViews();
      v.offPointer = routePointer(el, {
        log: (e) => {
          rouse();
          note({ t: clock.t, view: v.id, e });
        },
        deliver: (e) => deliverPointer(v, e),
      });
      v.offResize = wakeWatch.observe(el);
      build(v);
      trackBeats();
      rouse();
      return { id: def.id, clock: v.navClock, dispose: () => disposeView(v) };
    },
    actor(p) {
      scheduler.register({ ...p, kind: "actor" });
      return {
        setOn(on) {
          scheduler.setOn(p.id, on);
          rouse();
        },
        get allowed() {
          return decisions.get(p.id)?.mode === "update";
        },
        dispose() {
          scheduler.unregister(p.id);
          decisions.delete(p.id);
        },
      };
    },
    handoff(at, from, to, def) {
      if (!views.has(at.id)) throw new Error(`stage: no view "${at.id}" to run a hand-off in`);
      const run = handoffs.add(at.id, from, to, def);
      rouse();
      // A press or a back wakes a sleeping stage: the run moves again.
      return Object.assign(Object.create(run) as HandoffRun, {
        press(): void {
          rouse();
          run.press();
        },
        back(): void {
          rouse();
          run.back();
        },
      });
    },
    guest(at, make, gopts) {
      const v = views.get(at.id);
      if (!v) throw new Error(`stage: no view "${at.id}" to add a guest to`);
      const host = paintHost(
        {
          renderer,
          element: v.el,
          layer() {
            const t = v.layer?.target;
            if (!t) throw new Error("stage-kit: a guest host is read outside the guest's draw");
            return t;
          },
          camera: () => viewCamera(v),
        },
        gopts,
      );
      const g: Guest = { make, host, painter: null };
      v.guests.push(g);
      v.mem.needsRender = true;
      rouse();
      return {
        dispose() {
          const i = v.guests.indexOf(g);
          if (i < 0) return;
          v.guests.splice(i, 1);
          if (g.painter && !v.disposed) {
            const painter = g.painter;
            guarded(v, "dispose", null, () => {
              try {
                painter.dispose?.();
              } finally {
                renderer.resetState();
              }
            });
          }
          v.mem.needsRender = true;
          rouse();
        },
      };
    },
    setFlag: setPageFlag,
    onFlag(name, fn) {
      let set = flagSubs.get(name);
      if (!set) flagSubs.set(name, (set = new Set()));
      set.add(fn);
      return () => void set.delete(fn);
    },
    onContext(fn) {
      contextSubs.add(fn);
      return () => void contextSubs.delete(fn);
    },
    setValue: setPageValue,
    now: () => {
      catchUp();
      return clock.t;
    },
    value: (name) => valueNow.get(name),
    onValue(name, fn) {
      let set = valueSubs.get(name);
      if (!set) valueSubs.set(name, (set = new Set()));
      set.add(fn);
      return () => void set.delete(fn);
    },
    bind: (el, owner, cueId, write) => {
      rouse();
      return bindings.add(el, owner, cueId, write);
    },
    bindAnimations: (root, owner, cueId) => {
      rouse();
      return bindings.add(root, owner, cueId, writeAnimations);
    },
    bound: () => bindings.elements(),
    player(sheet, hooks) {
      const id = sheet.scene;
      if (players.has(id) || views.has(id)) throw new Error(`stage: "${id}" is already a view or a player`);
      const pc = createBeatClock(sheet);
      players.set(id, pc);
      playerSheets.set(id, sheet);
      if (hooks) playerHooks.set(id, hooks);
      trackBeats();
      wake(id);
      rouse();
      return {
        clock: logNavigation(pc, id, note, () => clock.t, rouse),
        dispose() {
          if (players.get(id) === pc) {
            players.delete(id);
            playerSheets.delete(id);
            playerHooks.delete(id);
            bindings.dropOwner(id);
            forgetBeats(id, sheet);
          }
        },
      };
    },
    seek: seekTo,
    pending(work, label = "work") {
      // Awake while work is pending: under the gate's log feed the loop holds the clock then, and work that lands changes the stage.
      rouse();
      pendingWork.add(work, label);
    },
    film(el, fopts) {
      if (filmRun !== null) throw new Error("stage: a stage runs one film");
      // The film is for a viewer's page: a test, a seek or a gate sees live alone, as without a film.
      const why = flags.stageTest ? "?stage-test" : flags.seek ? "?seek" : opts.headless === true || flags.headless ? "?headless" : reduced ? "reduced motion" : null;
      if (why !== null) {
        console.info(`stage-kit: film off: ${why}`);
        return { state: () => "off", dispose: () => undefined };
      }
      /** The film view, found once and kept while it stays the stage's: live frames read it, and a kept one allocates nothing. */
      let found: View | undefined;
      const filmView = (): View | undefined => {
        if (found !== undefined && views.get(found.id) === found) return found;
        found = undefined;
        for (const v of views.values()) if (v.el === el) found = v;
        return found;
      };
      /** How many hand-off runs the shared-id check has seen: it runs again when a view makes another. */
      let checkedRuns = 0;
      const run = createFilmRun(el, fopts, {
        clock,
        live: true,
        view() {
          const v = filmView();
          if (!v) return null;
          const runs = handoffs.state();
          if (runs.length !== checkedRuns) {
            checkedRuns = runs.length;
            // `Handoffs.pin` finds a run by its hand-off's id, so a second run with the same id would be held with this one.
            const id = runs.find((h) => h.at === v.id)?.id;
            if (id !== undefined && runs.filter((h) => h.id === id).length > 1) queueMicrotask(() => filmRun?.off(`two views run the hand-off "${id}"`));
          }
          return { ready: v.status === "ready" && v.instance !== null && v.cut !== null && v.target !== null, mode: v.mode };
        },
        others: () => [...views.values()].some((v) => v.el !== el),
        pendingDone: () => pendingWork.count() === 0,
        frame(real, draw, warmAt) {
          filmDrew = false;
          const v = filmView();
          if (warmAt !== undefined && v) {
            // The warm-up draw must not be skipped as unchanged or as a margin view's.
            v.mem.needsRender = true;
            v.blank = true;
          }
          commit(() => frame(real, draw));
          return filmDrew;
        },
        run() {
          const v = filmView();
          const r = v ? handoffs.state().find((h) => h.at === v.id) : undefined;
          return r ? { dur: r.dur, at: r.p * r.dur } : null;
        },
        runAt() {
          const v = filmView();
          return v ? handoffs.seconds(v.id) : null;
        },
        pinRun(seconds) {
          const v = filmView();
          const r = v ? handoffs.state().find((h) => h.at === v.id) : undefined;
          if (r) handoffs.pin(r.id, seconds === null ? null : Math.min(1, Math.max(0, seconds / r.dur)), false);
        },
        redraw() {
          const v = filmView();
          if (v) {
            v.mem.needsRender = true;
            v.blank = true;
          }
          rouse();
        },
        wake: () => rouse(),
        log: (m) => console.info(`stage-kit: ${m}`),
      });
      filmRun = run;
      rouse();
      return {
        state: () => run.state(),
        dispose() {
          run.dispose();
          // The view is live's own from here, and the stage may run another film.
          if (filmRun === run) filmRun = null;
          rouse();
        },
      };
    },
    seekScene,
    ready(id) {
      if (isReady(id)) return Promise.resolve();
      return new Promise<void>((resolve) => {
        const fns = readyWaiters.get(id) ?? [];
        fns.push(resolve);
        readyWaiters.set(id, fns);
      });
    },
    get reduced() {
      return reduced;
    },
    get replaying() {
      return replaying;
    },
    renderer,
    dispose() {
      if (disposed) return;
      disposed = true;
      filmRun?.dispose();
      cancelAnimationFrame(raf);
      wakeWatch.dispose();
      offSchedWatch();
      window.removeEventListener("scroll", onScroll);
      inputLog.clear();
      source.clear();
      flagSubs.clear();
      valueSubs.clear();
      unwatchReduced();
      bindings.clear();
      players.clear();
      playerHooks.clear();
      readyWaiters.clear();
      pageAnims.release();
      canvas.removeEventListener("webglcontextlost", onLost);
      document.removeEventListener("visibilitychange", onVisibility);
      canvas.removeEventListener("webglcontextrestored", onRestored);
      for (const v of [...views.values()]) disposeView(v);
      frameTarget?.dispose();
      compositor.dispose();
      finish.dispose();
      bans.uninstall();
      renderer.dispose();
      canvas.remove();
      shell.remove();
      uninstallHooks();
    },
  };
}
