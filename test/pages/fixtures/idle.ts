// Fixture for the idle tests: one view whose scene answers `same` once its picture is drawn, so the page comes to rest.
// The scene is red, or green while flag "open" is set. Query flags: ?stage-test&headless (the hooks), ?hold (the sheet has two time beats,
// 0.3 s each, the first held 0.6 s: the clock owes a move on until about 1.2 s), ?player (a page player with a `step` hook), ?player=rest
// (the same player, whose hooks answer `rest()` true), ?sway (the scene answers `rest`: it moves on its clock and never sleeps), ?sway=live
// (the same, and its def asks for live grain: `restGrain: "live"`), ?move (the scene answers neither `same` nor `rest`: a real change every frame).
// ?glide=<ms> (the stage's `moveScale: 0.5`; the scene answers nothing, each update busy-waiting <ms>, while `window.__gliding` is not false,
// and `same` after: a slow move that ends).
// ?handoff (the scene is the end side of a 0.2 s hand-off from an instance of its own def: once the run has ended, its answer is the view's).
// `__fx.count` counts the rAF callbacks run and the WebGL draw calls made, with the page time of each frame.
import type * as T from "three";
import { createStage } from "../../../src/index.js";
import { drawCopy } from "../../../src/stage/copy.js";
import type { CueSheet, HandoffDef, SceneDef, SceneInstance, StageContext } from "../../../src/index.js";

const q = new URLSearchParams(location.search);

const count = { frames: 0, draws: 0, frameAt: [] as number[] };
// The kit asks for frames through the gate's original when there is one, else through the window's.
const holder = ((window as unknown as { __stageOriginals?: { requestAnimationFrame(cb: FrameRequestCallback): number } }).__stageOriginals ?? window) as {
  requestAnimationFrame(cb: FrameRequestCallback): number;
};
const raf = holder.requestAnimationFrame.bind(window);
holder.requestAnimationFrame = (cb: FrameRequestCallback): number =>
  raf((ts) => {
    count.frames++;
    count.frameAt.push(ts);
    cb(ts);
  });
const gl2 = WebGL2RenderingContext.prototype as unknown as Record<string, (...a: unknown[]) => unknown>;
for (const name of ["drawArrays", "drawElements", "drawArraysInstanced", "drawElementsInstanced", "drawRangeElements", "blitFramebuffer"]) {
  const real = gl2[name] as (...a: unknown[]) => unknown;
  gl2[name] = function (this: unknown, ...a: unknown[]) {
    count.draws++;
    return real.apply(this, a);
  };
}

const CUE = { role: "lead", start: 0, dur: 0.3, ease: "linear", motion: "nothing moves on screen", rel: "none", src: "test fixture: idle.html" } as const;
const sheet: CueSheet = q.has("hold")
  ? { scene: "a", beats: [{ id: "one", drive: "time", hold: 0.6, cues: [{ ...CUE, id: "one" }] }, { id: "two", drive: "time", cues: [{ ...CUE, id: "two" }] }] }
  : { scene: "a", beats: [{ id: "only", drive: "time", cues: [{ ...CUE, id: "only" }] }] };

let open = false;
const log = { renders: 0 };

const def: SceneDef = {
  id: "a",
  cost: "light",
  finish: "plain",
  ...(q.get("sway") === "live" && { restGrain: "live" as const }),
  sheet,
  create(ctx: StageContext) {
    const THREE = ctx.THREE as typeof T;
    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2);
    camera.position.z = 1;
    const mat = new THREE.MeshBasicMaterial({ color: 0xc04020 });
    scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat));
    let drawn: boolean | null = null;
    return {
      reset() {
        drawn = null;
      },
      update() {
        if (q.has("sway")) return { rest: true };
        if (q.has("move")) return undefined;
        if (q.has("glide") && (window as unknown as { __gliding?: boolean }).__gliding !== false) {
          const until = performance.now() + Number(q.get("glide")); // motion-kit:not-motion
          while (performance.now() < until) {
            // A slow move frame, on purpose.
          }
          return undefined;
        }
        return drawn === open ? { same: true } : undefined;
      },
      render(target: T.WebGLRenderTarget) {
        mat.color.set(open ? 0x40c040 : 0xc04020);
        drawn = open;
        log.renders++;
        ctx.renderer.setRenderTarget(target);
        ctx.renderer.render(scene, camera);
      },
      dispose() {
        mat.dispose();
      },
    };
  },
};

const stage = createStage({ headless: q.has("headless"), ...(q.has("glide") && { moveScale: 0.5 }) });
const el = document.getElementById("a") as HTMLElement;
let made: { ctx: StageContext; scene: SceneInstance } | null = null;
const view = stage.view(el, {
  ...def,
  create(ctx) {
    const scene = def.create(ctx) as SceneInstance;
    made = { ctx, scene };
    return scene;
  },
});
if (q.has("handoff") && made !== null) {
  const { ctx, scene } = made as { ctx: StageContext; scene: SceneInstance };
  const cut: HandoffDef = {
    id: "cut",
    dur: 0.2,
    create: (c) => ({ render: ({ A, B, out }) => drawCopy(c.renderer, B ?? A, out as T.WebGLRenderTarget) }),
  } as HandoffDef;
  void stage.handoff(view, { kind: "scene", scene: def.create(ctx) as SceneInstance }, { kind: "scene", scene }, cut);
}
stage.onFlag("open", (v) => {
  open = v;
});
const hooked = { steps: 0 };
if (q.has("player")) {
  const rest = q.get("player") === "rest";
  stage.player(
    { scene: "film", beats: [{ id: "only", drive: "step", cues: [{ ...CUE, id: "film" }] }] },
    { step: () => void hooked.steps++, ...(rest && { rest: () => true }) },
  );
}

(window as unknown as { __fx: unknown }).__fx = { stage, view, count, log, hooked, el };
