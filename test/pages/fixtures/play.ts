// Fixture for the probe's play mode: a page taller than its window, whose first view draws late and then plays one hand-off by itself, with no
// press and no scroll. A second view stands far below: the stage parks it, so it never answers.
// ?late=<ms>: the first view's scene takes that long to make. ?tail=<s>: how long the end side still moves after the hand-off ends. ?endless: it
// always moves. ?jank=<s>: from that page time each update of the end side holds the thread, so frames run slow. ?stall: the draw of the first
// picture holds the thread. ?reduced: the page asks for reduced motion.
// A play that goes on after a rest: ?start=<s>: the hand-off begins s seconds after the first picture, which stands still till then. ?again=<s>: a
// second hand-off begins s seconds after the first ends. ?pend=<s>: the same, with the wait registered as pending work. ?player=<s>: the same,
// with a page player that is busy till then. ?css=<s>: a CSS animation of s seconds starts on a bound element when the hand-off ends.
// No hand-off: ?hold: the scene answers `same` from the start while a cue of its beat runs. ?still: it answers `same` and no cue runs.
// ?restless: it never answers `same`, and no cue runs.
// Failures: ?throw=<s>: the end side's update (or under ?hold the view's own) throws from that page time. The view's own scene answers `same`,
// so a page whose hand-off the stage dropped looks at rest. ?drop=<s>: the view is disposed s
// seconds after the first picture. ?lose=<s>: the graphics context is lost then. ?boom=throw|reject: the page fails before it makes a view.
// ?below: the first view is below the window too, so nothing is drawn.
import type * as T from "three";
import { createStage } from "../../../src/index.js";
import type { HandoffDef, SceneInstance, StageContext, ViewHandle } from "../../../src/index.js";

const q = new URLSearchParams(location.search);
const num = (name: string): number => Number(q.get(name) ?? 0);

if (q.get("boom") === "throw") throw new Error("boom before the view");
if (q.get("boom") === "reject") {
  void Promise.reject(new Error("boom in a promise"));
  await new Promise(() => undefined);
}
if (q.has("reduced")) document.documentElement.dataset["motion"] = "reduced";

/** The hand-off's length, s. */
const DUR = 1.5;
/** The cue under ?hold, s. */
const HOLD = 2;
/** The time one janked update holds the thread, ms: well past the slow watch's 20 ms. */
const BUSY = 40;
/** The time the first picture holds the thread under ?stall, ms: past a long task's 100 ms. */
const STALL = 150;

const frame = (): Promise<void> => new Promise((resolve) => requestAnimationFrame(() => resolve())); // motion-kit:not-motion
let frames = 0;
const count = (): void => {
  frames++;
  requestAnimationFrame(count); // motion-kit:not-motion
};
requestAnimationFrame(count); // motion-kit:not-motion

/**
 * What the test reads: the frames gone by at the first picture, at the first `same` of the last end side, and when the page's own last work was
 * done, and the time of that first draw.
 */
const play = { first: null as number | null, firstAt: 0, end: null as number | null, done: null as number | null, ends: 0, slowAt: null as number | null, lens: q.get("lens"), frames: () => frames };
(window as unknown as { __play: typeof play }).__play = play;

function hold(ms: number): void {
  const until = performance.now() + ms; // motion-kit:not-motion
  while (performance.now() < until); // motion-kit:not-motion
}

/** Runs `fn` after `s` seconds. */
function after(s: number, fn: () => void): void {
  const until = performance.now() + s * 1000; // motion-kit:not-motion
  const wait = (): void => {
    if (performance.now() < until) requestAnimationFrame(wait); // motion-kit:not-motion
    else fn();
  };
  requestAnimationFrame(wait); // motion-kit:not-motion
}

function picture(): void {
  if (play.first !== null) return;
  play.first = frames;
  play.firstAt = performance.now(); // motion-kit:not-motion
  atFirstPicture();
  if (q.has("stall")) hold(STALL);
}

/** The end side of the first hand-off has ended: the page's later work starts. */
let ended = false;

function scene(ctx: StageContext, side: "only" | "from" | "to"): SceneInstance {
  const THREE = ctx.THREE as typeof T;
  const empty = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera();
  let p = 0;
  let endedAt: number | null = null;
  let rested = false;
  return {
    camera,
    enter(v) {
      p = v;
    },
    update(s) {
      if (s.slow && play.slowAt === null) play.slowAt = s.t;
      if (side === "to" && p >= 1 && endedAt === null) {
        endedAt = s.t;
        play.ends++;
        if (!ended) {
          ended = true;
          atFirstEnd();
        }
      }
      const played = q.has("hold") || q.has("still") || (side === "only" && (q.has("start") || q.has("throw")));
      const moving = q.has("endless") || q.has("restless") || (!played && (endedAt === null || s.t < endedAt + num("tail")));
      if (side === "to" && !moving && !rested) {
        rested = true;
        play.end = frames;
      }
      if (side === "to" && moving && q.has("jank") && s.t >= num("jank")) hold(BUSY);
      const throwing = q.has("hold") ? side === "only" : side === "to";
      if (throwing && q.has("throw") && s.t >= num("throw")) throw new Error("boom mid play");
      return { same: !moving };
    },
    render(target) {
      picture();
      ctx.renderer.setRenderTarget(target);
      ctx.renderer.render(empty, camera);
    },
    dispose() {},
  };
}

const through: HandoffDef = {
  id: "go",
  dur: DUR,
  create: (ctx) => ({
    render({ out }) {
      picture();
      ctx.renderer.setRenderTarget(out);
      ctx.renderer.clear();
    },
  }),
};

const stage = createStage({});
const animated = q.has("css");
const cue = (dur: number) => ({ id: "wait", role: "lead" as const, start: 0, dur, ease: "linear" as const, src: "test", motion: "m", rel: "none" });
// The ?css page binds an element to a cue, so the stage counts that element's CSS animations.
const cues = q.has("hold") ? [cue(HOLD)] : animated ? [cue(0.01)] : [];
if (q.has("below")) (document.getElementById("v") as HTMLElement).style.top = "6000px";
let made: StageContext | null = null;
const view: ViewHandle = stage.view(document.getElementById("v") as HTMLElement, {
  id: "v",
  cost: "light",
  sheet: { scene: "v", beats: [{ id: "only", drive: "time", cues }] },
  async create(ctx) {
    made = ctx;
    const until = performance.now() + num("late"); // motion-kit:not-motion
    do await frame();
    while (performance.now() < until); // motion-kit:not-motion
    if (!["hold", "still", "restless", "start"].some((name) => q.has(name))) begin();
    return scene(ctx, "only");
  },
});

/** Starts the hand-off, or another one in its place. */
function begin(): void {
  const ctx = made as StageContext;
  void stage.handoff(view, { kind: "scene", scene: scene(ctx, "from") }, { kind: "scene", scene: scene(ctx, "to") }, through);
}

const bound = document.getElementById("css") as HTMLElement;
if (animated) stage.bind(bound, "v", "wait", () => undefined);

// A player that is busy until the page's last work: the stage does not rest while its `rest()` says no.
let busy = q.has("player");
if (busy) stage.player({ scene: "p", beats: [{ id: "only", drive: "time", cues: [] }] }, { step: () => undefined, rest: () => !busy });

function atFirstPicture(): void {
  if (q.has("start")) after(num("start"), begin);
  if (q.has("drop")) after(num("drop"), () => view.dispose());
  if (q.has("lose")) after(num("lose"), () => stage.renderer.getContext().getExtension("WEBGL_lose_context")?.loseContext());
}

function atFirstEnd(): void {
  const next = (): void => {
    play.done = frames;
    busy = false;
    begin();
  };
  if (q.has("again")) after(num("again"), next);
  if (q.has("player")) after(num("player"), next);
  if (q.has("pend")) after(0, () => stage.pending(new Promise<void>((resolve) => after(num("pend"), resolve)).then(next), "the second part"));
  if (q.has("css")) {
    after(0, () => {
      bound.style.animation = `fade ${num("css")}s linear`;
      after(num("css"), () => (play.done = frames));
    });
  }
}

stage.view(document.getElementById("w") as HTMLElement, { id: "w", cost: "light", sheet: { scene: "w", beats: [{ id: "only", drive: "time", cues: [] }] }, create: (ctx) => scene(ctx, "from") });
