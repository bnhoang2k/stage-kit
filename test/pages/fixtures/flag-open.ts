// Fixture for the page-clock tests of CSS transitions (test/pages/seek.test.ts). One view, "v", whose placeholder sits inside `.right`, a floor that
// fades in after an open (`opacity .8s ease .6s`). The section root is bound with `stage.bind`, so the stage runs the
// transitions under it on the page clock; the flag "open" sets its data-state. A second root, "#cued", is bound with `bindAnimations`: its web
// animation follows the film's cue. Query flags: ?stage-test and ?headless (the stage reads both).
import "./no-float.js";
import type * as T from "three";
import { createStage } from "../../../src/index.js";
import type { CueSheet, GradeInput, SceneDef } from "../../../src/index.js";

/** A grade that leaves the light alone, so a picture depends only on the cues. */
const IDENTITY: GradeInput = { tone: "none", vignette: 0, grain: 0, bloom: { strength: 0 } };
/** Every number that times the page, in seconds. The floor's transition is in the CSS. */
const MOTION = { film: 4, bar: 1 };

const cue = (id: string, dur: number) => ({ id, role: "lead" as const, start: 0, dur, ease: "linear" as const, src: "test", motion: "m", rel: "none" });

const SHEET: CueSheet = { scene: "v", beats: [{ id: "rest", drive: "step", cues: [cue("rest", 0)] }] };

/** ?rest: the scene answers `rest` and changes colour with the scene clock. */
const REST_SCENE = new URLSearchParams(location.search).has("rest");

const scene: SceneDef = {
  id: "v",
  cost: "light",
  finish: "bypass",
  sheet: SHEET,
  create(ctx) {
    const THREE = ctx.THREE as typeof T;
    const sc = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2);
    camera.position.z = 1;
    const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.9, 0.9, 0.9) });
    sc.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat));
    return {
      update(s) {
        s.grade(IDENTITY);
        // ?rest: the scene answers `rest` (it still moves) and its colour follows the scene clock: a frame that answers `rest` must still draw.
        if (REST_SCENE) {
          const g = 0.2 + 0.6 * (s.t % 1);
          mat.color.setRGB(g, g, g);
          return { rest: true };
        }
        return undefined;
      },
      render(target: T.WebGLRenderTarget) {
        ctx.renderer.setRenderTarget(target);
        ctx.renderer.render(sc, camera);
      },
      dispose() {
        mat.dispose();
      },
    };
  },
};

const stage = createStage();
const root = document.getElementById("sec") as HTMLElement;
const right = root.querySelector(".right") as HTMLElement;
stage.view(document.getElementById("view") as HTMLElement, scene);
stage.bind(root, "v", "rest", () => undefined);
// A script animation inside the bound root: the page's own code times it, so the stage leaves it alone and a seek does not end it.
const spin = (document.getElementById("spin") as HTMLElement).animate([{ transform: "rotate(0deg)" }, { transform: "rotate(360deg)" }], { duration: 1000, iterations: Infinity });
stage.onFlag("open", (v) => {
  root.dataset["state"] = v ? "open" : "rest";
});

// The cue-owned root: a linear web animation, set each frame to the film's cue times its length.
const film = stage.player({ scene: "film", beats: [{ id: "run", drive: "time", cues: [cue("slide", MOTION.film)] }] });
const cued = document.getElementById("cued") as HTMLElement;
const bar = document.getElementById("bar") as HTMLElement;
const anim = bar.animate([{ transform: "translateX(0px)" }, { transform: "translateX(160px)" }], { duration: MOTION.bar * 1000, easing: "linear" });
stage.bindAnimations(cued, "film", "slide");

// ?unclocked: page code that runs its own clock. After every seek returns it plays the floor's transition again, as a page that restarts its own
// CSS motion would; the stage has no step left to pause it, so the gate's seek-twice must see it running.
if (new URLSearchParams(location.search).has("unclocked")) {
  const hooks = (window as unknown as { __stage: { seek(ms: number, log?: unknown): void } }).__stage;
  const seek = hooks.seek.bind(hooks);
  hooks.seek = (ms, log) => {
    seek(ms, log);
    for (const a of root.getAnimations({ subtree: true })) if ("transitionProperty" in a) a.play();
  };
}

// ?unbind: a second bound root whose one-second animation finishes, then the page unbinds the root and keeps the element.
const gone = document.getElementById("gone") as HTMLElement;
let unbindGone: (() => void) | null = null;
if (new URLSearchParams(location.search).has("unbind")) {
  gone.dataset["on"] = "";
  unbindGone = stage.bind(gone, "v", "rest", () => undefined);
}

const canvas = stage.renderer.domElement;
/** How many pixels of the stage's drawing buffer are not clear. */
function lit(): number {
  const gl = stage.renderer.getContext();
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  const out = new Uint8Array(canvas.width * canvas.height * 4);
  gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, out);
  let n = 0;
  for (let i = 0; i < out.length; i += 4) if ((out[i + 3] as number) > 0) n++;
  return n;
}

(window as unknown as Record<string, unknown>)["__fx"] = {
  stage,
  /** The floor's computed opacity, as the page shows it. */
  opacity: (): string => getComputedStyle(right).opacity,
  lit,
  /** The cue-owned animation's time and the film cue's value now. */
  cued: () => ({ time: Number(anim.currentTime), k: film.clock.k("slide"), len: MOTION.bar * 1000 }),
  /** The CSS animation under the cue-owned root: its time and the cue's value now. */
  cssCued: () => {
    const a = document.getElementById("cssbar")!.getAnimations()[0]!;
    // Longer than the film's run to the seek point, so a page-clock write would differ from the cue's, not just reach the end first.
    return { time: Number(a.currentTime), k: film.clock.k("slide"), len: Number(a.effect!.getComputedTiming().endTime) };
  },
  /** The fill-none animation's translateX now, px (0 once it has finished). */
  pulseX: () => new DOMMatrix(getComputedStyle(document.getElementById("pulse") as HTMLElement).transform).m41,
  /** Page code starts a transition the log has no event for. */
  toggleLive: (on: boolean) => {
    if (on) root.dataset["live"] = "";
    else delete root.dataset["live"];
  },
  /** The transition's opacity and how many animations it has. */
  live: () => {
    const el = document.getElementById("liveel") as HTMLElement;
    return { opacity: getComputedStyle(el).opacity, animations: el.getAnimations().length };
  },
  /** The running-before-bound animation's time now, ms. */
  lateTime: () => Number(document.getElementById("lateBar")!.getAnimations()[0]!.currentTime),
  /** Binds the late root: from now the stage clocks the animation already running under it. */
  bindLate: () => {
    stage.bind(document.getElementById("late") as HTMLElement, "v", "rest", () => undefined);
  },
  /** ?unbind: unbinds the second root; its element stays in the page. */
  unbindGone: () => unbindGone?.(),
  /** The unbound root's animations: how many, and the play state of each. */
  goneAnims: () => document.getElementById("gonePulse")!.getAnimations().map((a) => a.playState),
  /** The script animation's state and time now. */
  spin: () => ({ state: spin.playState, time: spin.currentTime === null ? null : Number(spin.currentTime) }),
};
