// Fixture for the logged open (test/pages/open.test.ts) and the gate's --log. One view, "sec", below the fold, in a section that opens on a DOM
// click: the click sets the stage flag "open:sec"; the page's onFlag listener does the open's work (the section's
// data-state, a fresh landing player "sec-open"), and a binding on the landing advances the view into its first step once it lands. "next"
// advances the view's logged clock. Query flags: ?stage-test and ?headless (the stage reads both); ?lazy mounts the view, its flag listener and its
// label binding only when the section is first reached by a scroll (for the gate's --log and its "views:" guard).
import "./no-float.js";
import type * as T from "three";
import { createStage } from "../../../src/index.js";
import type { CueSheet, GradeInput, PlayerHandle, SceneDef } from "../../../src/index.js";

/** A grade that leaves the light alone, so a picture depends only on the cues. */
const IDENTITY: GradeInput = { tone: "none", vignette: 0, grain: 0, bloom: { strength: 0 } };
/** Every number that times the page, in seconds. */
const MOTION = { land: 0.4, step: 0.5 };

const cue = (id: string, dur: number) => ({ id, role: "lead" as const, start: 0, dur, ease: "linear" as const, src: "test", motion: "m", rel: "none" });

const SHEET: CueSheet = {
  scene: "sec",
  beats: [
    { id: "rest", drive: "step", cues: [cue("rest", 0)] },
    { id: "one", drive: "step", cues: [cue("one", MOTION.step)] },
    { id: "two", drive: "step", cues: [cue("two", MOTION.step)] },
    { id: "three", drive: "step", cues: [cue("three", MOTION.step)] },
  ],
};
const LANDING: CueSheet = { scene: "sec-open", beats: [{ id: "land", drive: "time", hold: 0, cues: [cue("land", MOTION.land)] }] };

const scene: SceneDef = {
  id: "sec",
  cost: "light",
  finish: "bypass",
  sheet: SHEET,
  create(ctx) {
    const THREE = ctx.THREE as typeof T;
    const sc = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2);
    camera.position.z = 1;
    const mat = new THREE.MeshBasicMaterial();
    sc.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat));
    return {
      update(s) {
        s.grade(IDENTITY);
        mat.color.setRGB(0.1 + 0.8 * s.k("one"), 0.1 + 0.8 * s.k("two"), 0.1 + 0.8 * s.k("three"));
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
const label = document.getElementById("label") as HTMLElement;
let view: ReturnType<typeof stage.view> | null = null;
function mount(): void {
  const sec = stage.view(document.getElementById("view") as HTMLElement, scene);
  view = sec;

  let landing: PlayerHandle | null = null;
  let offLanding = (): void => undefined;
  let armed = false;
  stage.onFlag("open:sec", (open) => {
    root.dataset["state"] = open ? "open" : "rest";
    offLanding();
    landing?.dispose();
    landing = null;
    if (open) {
      armed = false;
      landing = stage.player(LANDING);
      offLanding = stage.bind(root, "sec-open", "land", (_el, v) => {
        if (v >= 1 && !armed && sec.clock.beat === 0) {
          armed = true;
          sec.clock.advance();
        }
      });
    } else {
      offLanding = () => undefined;
      while (sec.clock.beat > 0) sec.clock.back();
    }
  });
  // the named value "sec:app" (an application, say): its listener writes it to the page; a seek puts it back and sets it again
  stage.onValue("sec:app", (v) => {
    root.dataset["app"] = v ?? "";
  });
  stage.bind(label, "sec", "rest", () => {
    label.textContent = root.dataset["state"] === "open" ? `beat ${sec.clock.beat}` : "rest";
  });
}
if (new URLSearchParams(location.search).has("lazy")) {
  const reached = (): void => {
    if (view || scrollY + innerHeight <= root.offsetTop) return;
    removeEventListener("scroll", reached);
    mount();
  };
  addEventListener("scroll", reached, { passive: true });
} else mount();
(document.getElementById("opener") as HTMLElement).addEventListener("click", () => stage.setFlag("open:sec", root.dataset["state"] !== "open"));
(document.getElementById("next") as HTMLElement).addEventListener("click", () => view?.clock.advance());
// a direct pick (a logged go: a cut to beat 3) and the named value; driven by the page test through window.__fx
const fx = {
  jump: (beat: number): void => view?.clock.go(beat),
  pick: (app: string): void => stage.setValue("sec:app", app),
};

(window as unknown as Record<string, unknown>)["__fx"] = {
  stage,
  ...fx,
  get view() {
    return view;
  },
};
