// Fixture for the `s.slow` tests: one view whose scene, while `window.__fx.busy`, blocks the main thread 30 ms in each update and answers nothing,
// so its frames miss their beat; after, it answers `same`. `__fx.seen` holds the `s.slow` of every render. The average rule of the governor is off
// (`minScale: 1`): a lower scale would draw the still picture again by itself. ?handoff (the view runs a 3 s hand-off between two instances of the
// scene). ?stage-test with ?headless, ?seek or ?live-sched.
import type * as T from "three";
import { createStage } from "../../../src/index.js";
import { drawCopy } from "../../../src/stage/copy.js";
import type { HandoffDef, SceneDef, SceneInstance, StageContext } from "../../../src/index.js";

const q = new URLSearchParams(location.search);
const fx = { busy: true, seen: [] as unknown[] };

const def: SceneDef = {
  id: "a",
  cost: "light",
  finish: "plain",
  sheet: {
    scene: "a",
    beats: [{ id: "only", drive: "time", cues: [{ id: "only", role: "lead", start: 0, dur: 0.3, ease: "linear", motion: "nothing moves on screen", rel: "none", src: "test fixture: slow.html" }] }],
  },
  create(ctx: StageContext) {
    const THREE = ctx.THREE as typeof T;
    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2);
    camera.position.z = 1;
    const mat = new THREE.MeshBasicMaterial({ color: 0xc04020 });
    scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat));
    return {
      update() {
        if (!fx.busy) return { same: true };
        const until = performance.now() + 30; // motion-kit:not-motion
        while (performance.now() < until) {
          // A slow frame, on purpose.
        }
        return undefined;
      },
      render(target: T.WebGLRenderTarget, s) {
        fx.seen.push(s.slow);
        ctx.renderer.setRenderTarget(target);
        ctx.renderer.render(scene, camera);
      },
      dispose() {
        mat.dispose();
      },
    };
  },
};

const stage = createStage({ headless: q.has("headless"), minScale: 1 });
let made: { ctx: StageContext; scene: SceneInstance } | null = null;
const view = stage.view(document.getElementById("a") as HTMLElement, {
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
    dur: 3,
    create: (c) => ({ render: ({ A, B, out }) => drawCopy(c.renderer, B ?? A, out as T.WebGLRenderTarget) }),
  } as HandoffDef;
  void stage.handoff(view, { kind: "scene", scene: def.create(ctx) as SceneInstance }, { kind: "scene", scene }, cut);
}

(window as unknown as { __fx: unknown }).__fx = fx;
