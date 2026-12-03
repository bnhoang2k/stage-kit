// Fixture for the pending barrier (test/pages/pending.test.ts, Stage.pending). A logged input, the flag "open", makes view "late" (a heavy scroll-driven
// floor: built only after its open). Its build waits on a wall-clock timer, as an engine import does: by default the scene's own async
// `create` awaits it (the stage registers it); with ?page the page awaits it before it calls `stage.view`, and registers that wait with
// `stage.pending` itself. The scene's colour follows its own clock, so its picture says how long it has been up in page time.
// ?lit: the scene declares a light at its centre and draws twice as bright (2.0 at the end of its beat), so the gate's hdr-headroom reads it.
// ?observe: a section with a film, in small. An element at the top of a tall page is watched by an IntersectionObserver; while it is in the window an
// actor "top" is on, and a hold rule holds the view (a film holding a nearby section's view). The view sits far below it, so a seek that ends scrolled
// down to the view must not be decided from the top of the page that its replay only passes through.
// Query flags: ?stage-test and ?headless (the stage reads both); ?page, ?lit and ?observe as above; ?stuck registers work at load that never settles (the gate's
// bound, gate.test.ts).
import "./no-float.js";
import type * as T from "three";
import { createStage } from "../../../src/index.js";
import type { CueSheet, GradeInput, SceneDef, ViewHandle } from "../../../src/index.js";

/** A grade that leaves the light alone, so a picture depends only on the scene clock. */
const IDENTITY: GradeInput = { tone: "none", vignette: 0, grain: 0, bloom: { strength: 0 } };
/** The build's wall-clock wait (ms): longer than a seek's whole replay and more than a few frames, so a seek that does not hold finishes first. */
const BUILD_MS = 400;
const PAGE_WAITS = new URLSearchParams(location.search).has("page");
const LIT = new URLSearchParams(location.search).has("lit");
/** ?lit: the colour's scale, so the light's channel ends at 2.0, above hdr-headroom's 1.0. */
const GAIN = LIT ? 2 : 1;

const SHEET: CueSheet = { scene: "late", beats: [{ id: "run", drive: "time", cues: [{ id: "run", role: "lead", start: 0, dur: 4, ease: "linear", src: "test", motion: "m", rel: "none" }] }] };

const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

function make(ctx: Parameters<SceneDef["create"]>[0]) {
  const THREE = ctx.THREE as typeof T;
  const sc = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2);
  camera.position.z = 1;
  const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0, 0, 0) });
  sc.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat));
  return {
    update(s: { t: number; grade(g: GradeInput): void }) {
      s.grade(IDENTITY);
      const g = Math.min(1, s.t / 4);
      mat.color.setRGB(GAIN * g, 0.5 * g, 1 - g);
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
}

const scene: SceneDef = {
  id: "late",
  cost: "light",
  finish: "bypass",
  sheet: SHEET,
  ...(LIT && { lights: [{ x: 0.5, y: 0.5 }] }),
  create: PAGE_WAITS
    ? (ctx) => make(ctx)
    : async (ctx) => {
        await wait(BUILD_MS); // the engine import a real build waits on
        return make(ctx);
      },
};

const OBSERVE = new URLSearchParams(location.search).has("observe");
const stage = createStage(OBSERVE ? { holds: [{ when: [{ participant: "top", state: "on" }], hold: ["late"] }] } : {});
if (OBSERVE) {
  document.body.style.height = "3000px";
  (document.getElementById("view") as HTMLElement).style.top = "1600px";
  const top = document.createElement("div");
  top.id = "top";
  Object.assign(top.style, { position: "absolute", left: "0", top: "0", width: "100px", height: "100px" });
  document.body.appendChild(top);
  const actor = stage.actor({ id: "top", cost: "light", priority: 0 });
  new IntersectionObserver((es) => actor.setOn(es.some((e) => e.isIntersecting))).observe(top);
}
if (new URLSearchParams(location.search).has("stuck")) stage.pending(new Promise<void>(() => {}), "fixture stuck");
const el = document.getElementById("view") as HTMLElement;
let view: ViewHandle | null = null;
let ask = 0;
stage.onFlag("open", (v) => {
  const mine = ++ask;
  if (!v) {
    view?.dispose();
    view = null;
    return;
  }
  if (view) return;
  if (!PAGE_WAITS) {
    view = stage.view(el, scene);
    return;
  }
  const built = wait(BUILD_MS).then(() => {
    if (mine === ask && !view) view = stage.view(el, scene);
  });
  stage.pending(built, "fixture build");
});

(window as unknown as Record<string, unknown>)["__fx"] = { stage, BUILD_MS };
