// Fixture for the seek tests and for motion-kit's gate. One view, "live" (see live-scene.ts), and a page player, "film", that drives two
// captions through page bindings. Query flags: ?stage-test and ?headless (the stage reads both), ?seek (motion-kit's fixed clock), ?still (the
// spinner holds, so a picture depends only on the cues), ?bypass (the view skips the finishing pass, so no dither), ?walk (the page loads an input log that presses the live view's input beat).
import "./no-float.js";
import { createStage } from "../../../src/index.js";
import type { InputEvent } from "../../../src/index.js";
import { liveScene } from "./live-scene.js";
import type { LiveLog, LiveMotion } from "./live-scene.js";

const q = new URLSearchParams(location.search);

/** Every number that times the page, in seconds. */
const MOTION: LiveMotion & { film: number; hand: number } = { reveal: 1, press: 0.5, film: 20, hand: 3600, ease: "linear" };

const stage = createStage();
const log: LiveLog = { updates: 0, renders: 0, pointer: [] };
stage.view(document.getElementById("live") as HTMLElement, liveScene("live", MOTION, { still: q.has("still"), bypass: q.has("bypass") }, log));

// The film: a page player with no view. One long linear beat, so its cue is a pure function of the page clock.
// Its hooks keep the time it was stepped (PlayerHooks): the sum of its steps, which a seek's reset puts back to 0.
// `replayed` counts the steps that ran with `stage.replaying` true, `live` the ones that ran with it false (Stage.replaying).
// `gap` sums the cut-off wall time (ms) the stage passed (PlayerHooks.step's gapMs): a player that runs on through a stall keeps t + gap / 1000.
const hooked = { t: 0, steps: 0, resets: 0, replayed: 0, live: 0, gap: 0 };
const film = stage.player(
  {
    scene: "film",
    beats: [{ id: "run", drive: "time", cues: [{ id: "slide", role: "lead", start: 0, dur: MOTION.film, ease: MOTION.ease, src: "test", motion: "m", rel: "none" }] }],
  },
  {
    step(dt, gapMs) {
      hooked.t += dt;
      hooked.gap += gapMs;
      hooked.steps += 1;
      if (stage.replaying) hooked.replayed += 1;
      else hooked.live += 1;
    },
    reset() {
      hooked.t = 0;
      hooked.steps = 0;
      hooked.resets += 1;
      hooked.replayed = 0;
      hooked.live = 0;
      hooked.gap = 0;
    },
  },
);
// ?clock: a second page player, "hand", whose one time beat is a clock (`clock: true`), an hour long, as a page's slow hand-driven player may be: the page reads
// its time and would start it again at its end. The seek checks' moments must not wait for that end.
if (q.has("clock")) {
  stage.player({
    scene: "hand",
    beats: [
      {
        id: "write",
        drive: "time",
        dur: MOTION.hand,
        hold: 0,
        clock: true,
        cues: [{ id: "hand.write", role: "static", start: 0, dur: MOTION.hand, ease: MOTION.ease, src: "test", motion: "m", rel: "none" }],
      },
    ],
  });
}
const cap = document.getElementById("cap") as HTMLElement;
const tcap = document.getElementById("tcap") as HTMLElement;
stage.bind(cap, "film", "slide", (el, v) => {
  (el as HTMLElement).style.opacity = String(v);
});
// A caption with words: it flips from "hidden" to "shown" at 10% of the film.
stage.bind(tcap, "film", "slide", (el, v) => {
  el.textContent = v >= 0.1 ? "shown" : "hidden";
});

const canvas = stage.renderer.domElement;

/** The whole drawing buffer, as bytes. */
function pixels(): Uint8Array {
  const gl = stage.renderer.getContext();
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  const out = new Uint8Array(canvas.width * canvas.height * 4);
  gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, out);
  return out;
}

/** FNV-1a over the drawing buffer: equal hashes mean equal pixels. */
function hash(): string {
  let h = 0x811c9dc5;
  for (const b of pixels()) {
    h ^= b;
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16);
}

const snaps = new Map<string, Uint8Array>();
/** Keeps the drawing buffer under a name. */
const snap = (name: string): void => void snaps.set(name, pixels());
/** The largest difference of one channel between two kept buffers, 0 to 255. */
function maxDiff(a: string, b: string): number {
  const x = snaps.get(a);
  const y = snaps.get(b);
  if (!x || !y || x.length !== y.length) return Infinity;
  let m = 0;
  for (let i = 0; i < x.length; i++) m = Math.max(m, Math.abs((x[i] as number) - (y[i] as number)));
  return m;
}

/** The page's content: what the bound captions show. */
const content = (): { opacity: string; text: string } => ({ opacity: cap.style.opacity, text: tcap.textContent ?? "" });

/** The views `later` registered whose scene is not made yet: `land(id)` makes it. */
const landing = new Map<string, () => void>();

/** Registers view `id` whose scene's `create` settles only when the test calls `land(id)`: page code's slow load (an import, a fetch) before
 *  the scene exists, for `Stage.ready`. No timer: the gate's audit allows no wall-clock timer in the page (a bundled marker cannot stay on its line). */
const later = (id: string): void => {
  const def = liveScene(id, MOTION, { still: true, bypass: false }, { updates: 0, renders: 0, pointer: [] });
  const el = document.createElement("div");
  el.style.cssText = "width: 64px; height: 64px";
  document.body.appendChild(el);
  stage.view(el, { ...def, create: (ctx) => new Promise((resolve) => landing.set(id, () => resolve(def.create(ctx)))) });
};
/** Makes the scene of view `id` that `later` registered. */
const land = (id: string): void => landing.get(id)?.();

/** Registers page player `id` now: page code that makes its player after its own lazy mount (a section's film), for `Stage.ready`. */
const laterPlayer = (id: string): void => {
  stage.player({
    scene: id,
    beats: [{ id: "run", drive: "time", cues: [{ id: "slide", role: "lead", start: 0, dur: 1, ease: MOTION.ease, src: "test", motion: "m", rel: "none" }] }],
  });
};

(window as unknown as Record<string, unknown>)["__fx"] = { stage, log, film, hooked, hash, snap, maxDiff, content, later, land, laterPlayer };

// ?walk: the page's recorded input log, for the probe walk. It presses the input beat of the live view once.
if (q.has("walk")) {
  const recorded: InputEvent[] = [{ t: 0, kind: "input", owner: "live" }];
  (window as unknown as { __stage?: { input(e: InputEvent[]): void } }).__stage?.input(recorded);
}
