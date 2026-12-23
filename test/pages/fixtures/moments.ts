// Fixture for `SceneInstance.warm`: a scene whose second material shows only once `__fx.show()` is called, and which lists that picture as a moment.
// ?none (it lists nothing), ?far (the view starts 1300 px down: near, and off an 800 px window), ?handoff (the listing scene is the end side of a hand-off).
// `__fx.log` keeps every draw in order: "moment", or "live" for a picture of the scene itself, with the frame it was drawn in.
import type * as T from "three";
import { createStage } from "../../../src/index.js";
import type { CueSheet, HandoffDef, SceneInstance, StageContext, Target } from "../../../src/index.js";

const q = new URLSearchParams(location.search);
const el = document.getElementById("view") as HTMLElement;
if (q.has("far")) el.style.top = "1300px";

const CUE = { id: "only", role: "lead", start: 0, dur: 0.2, ease: "linear", motion: "nothing moves on screen", rel: "none", src: "test fixture: moments.html" } as const;
const sheet: CueSheet = { scene: "a", beats: [{ id: "only", drive: "time", cues: [CUE] }] };

const stage = createStage();
const fx = {
  log: [] as { what: string; frame: number }[],
  resets: 0,
  late: false,
  show(): void {
    fx.late = true;
  },
};
const frame = (): number => (window as unknown as { __stage: { frames(): number } }).__stage.frames();

function scene(ctx: StageContext, lists: boolean): SceneInstance {
  const THREE = ctx.THREE as typeof T;
  const world = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2);
  camera.position.z = 1;
  const first = new THREE.Mesh(new THREE.PlaneGeometry(1, 2), new THREE.MeshBasicMaterial({ color: 0xc04020 }));
  const second = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshNormalMaterial());
  second.position.x = 0.5;
  second.visible = false;
  world.add(first, second);
  const draw = (target: Target): void => {
    ctx.renderer.setRenderTarget(target);
    ctx.renderer.render(world, camera);
  };
  return {
    ...(lists && {
      warm: [
        {
          id: "second",
          draw(target: Target) {
            fx.log.push({ what: "moment", frame: frame() });
            second.visible = true;
            draw(target);
          },
        },
      ],
    }),
    reset() {
      fx.resets++;
    },
    update() {
      second.visible = fx.late;
    },
    render(target) {
      fx.log.push({ what: "live", frame: frame() });
      draw(target);
    },
    dispose() {},
  };
}

let ctx: StageContext | null = null;
const view = stage.view(el, { id: "a", cost: "light", finish: "plain", sheet, create: (c) => ((ctx = c), scene(c, !q.has("none") && !q.has("handoff"))) });
if (q.has("handoff") && ctx !== null) {
  const through: HandoffDef = {
    id: "through",
    dur: 0.2,
    create(c) {
      const THREE = c.THREE as typeof T;
      const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ depthTest: false }));
      const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
      return {
        render({ A, B, p, out }) {
          quad.material.map = p < 1 && A ? A : B;
          quad.material.needsUpdate = quad.material.version === 0;
          c.renderer.setRenderTarget(out);
          c.renderer.render(quad, cam);
        },
      };
    },
  } as HandoffDef;
  void stage.handoff(view, { kind: "scene", scene: scene(ctx, false) }, { kind: "scene", scene: scene(ctx, true) }, through);
}
(window as unknown as { __fx: unknown }).__fx = fx;
