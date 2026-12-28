// Fixture for what a hand-off costs while it waits and after it has ended. View `top` is in the window. View `run`, two windows below it, hosts a
// hand-off made at load from a red side the page makes to the view's own scene. Both scenes answer `same` once their picture is drawn.
// The red side keeps a hold of the view's scene, as a room does that shows the next place through its window: its corner quad has that scene's colour.
// Query flags: ?near (view `run` is in the window), ?held (a flag holds it: `__fx.stage.setFlag("free", true)` lets it go), ?dur=<seconds> (default 1),
// ?busy=<ms> (while `__fx.busy`, view `top` moves and each update of it holds the thread that long), ?sides (each scene draws through a target of its own).
import type * as T from "three";
import { readPx } from "./pixels.js";
import { createStage, crossfade } from "../../../src/index.js";
import type { HandoffDef, SceneInstance, StageContext, ViewHandle } from "../../../src/index.js";

const q = new URLSearchParams(location.search);
if (q.has("near")) document.body.classList.add("near");

type Made = SceneInstance & { colour: T.Color; gone: boolean };
/**
 * `enter`: the progress each update of the end side got. `renders`: each scene's draws. `passes`: the hand-off's own draws. `late`: draws of a scene
 * that was disposed. `made`: how often the view made its scene.
 */
const fx = { busy: true, enter: [] as number[], renders: { top: 0, red: 0, end: 0 } as Record<string, number>, passes: 0, late: 0, made: 0 };

function plane(id: string, ctx: StageContext, hex: number, corner?: () => T.Color): Made {
  const THREE = ctx.THREE as typeof T;
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2);
  camera.position.z = 1;
  const mat = new THREE.MeshBasicMaterial({ color: hex });
  scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat));
  const seen = new THREE.MeshBasicMaterial();
  if (corner) {
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.4), seen);
    quad.position.set(-0.8, 0.8, 0.5);
    scene.add(quad);
  }
  const own = q.has("sides") ? ctx.target(8, 8) : null;
  let drawn: string | null = null;
  const made: Made = {
    colour: mat.color,
    gone: false,
    reset() {
      drawn = null;
    },
    enter(p) {
      if (id === "end") fx.enter.push(p);
    },
    update() {
      if (id === "top" && q.has("busy") && fx.busy) {
        const until = performance.now() + Number(q.get("busy")); // motion-kit:not-motion
        while (performance.now() < until) {
          // A slow frame, on purpose.
        }
        return undefined;
      }
      return drawn === mat.color.getHexString() ? { same: true } : undefined;
    },
    render(target: T.WebGLRenderTarget) {
      fx.renders[id] = (fx.renders[id] ?? 0) + 1;
      if (made.gone) fx.late++;
      drawn = mat.color.getHexString();
      if (corner) seen.color.copy(corner());
      if (own) {
        ctx.renderer.setRenderTarget(own as T.WebGLRenderTarget);
        ctx.renderer.render(scene, camera);
      }
      ctx.renderer.setRenderTarget(target);
      ctx.renderer.render(scene, camera);
    },
    dispose() {
      made.gone = true;
      mat.dispose();
      seen.dispose();
    },
  };
  return made;
}

const stage = createStage({ headless: q.has("headless"), ...(q.has("held") && { holds: [{ when: [{ flag: "free", is: false }], hold: ["run"] }] }) });
const at = (id: string): HTMLElement => document.getElementById(id) as HTMLElement;
const sheet = (scene: string) => ({ scene, beats: [{ id: "only", drive: "step" as const, cues: [] }] });
stage.view(at("top"), { id: "top", cost: "light", finish: "bypass", sheet: sheet("top"), create: (c) => plane("top", c, 0x808080) });
let ctx: StageContext | null = null;
let end: Made | null = null;
const view: ViewHandle = stage.view(at("run"), {
  id: "run",
  cost: "light",
  finish: "bypass",
  sheet: sheet("run"),
  create(c) {
    ctx = c;
    fx.made++;
    return (end = plane("end", c, 0x0000ff));
  },
});
const c = ctx as unknown as StageContext;
const live = end as unknown as Made;
const red = plane("red", c, 0xff0000, () => live.colour);
const def: HandoffDef = {
  id: "crossfade",
  dur: Number(q.get("dur") ?? 1),
  create(cx) {
    const inner = crossfade.create(cx);
    return { render: (a) => (fx.passes++, inner.render(a)) };
  },
};
let painted = false;
const run = stage.handoff(view, { kind: "scene", scene: red }, { kind: "scene", scene: live }, def);

(window as unknown as { __fx: unknown }).__fx = Object.assign(fx, {
  stage,
  view,
  run,
  /** Changes the colour of the end side, as the page last knew it. The flag wakes a stage that sleeps. */
  paint(hex: number) {
    live.colour.setHex(hex);
    stage.setFlag("painted", (painted = !painted));
  },
  px: (x: number, y: number) => readPx(stage.renderer.getContext(), stage.renderer.domElement, x, y),
  textures: () => stage.renderer.info.memory.textures,
  /** Loses the graphics context and gives it back; resolves once the stage has drawn again. */
  lose: () =>
    new Promise<void>((resolve, reject) => {
      const canvas = stage.renderer.domElement;
      const ext = canvas.getContext("webgl2")?.getExtension("WEBGL_lose_context");
      if (!ext) return reject(new Error("WEBGL_lose_context is missing"));
      // The browser allows restoreContext only after the lost event has finished dispatching.
      canvas.addEventListener("webglcontextlost", () => setTimeout(() => ext.restoreContext(), 0), { once: true }); // motion-kit:not-motion
      canvas.addEventListener("webglcontextrestored", () => requestAnimationFrame(() => requestAnimationFrame(() => resolve())), { once: true }); // motion-kit:not-motion
      ext.loseContext();
    }),
});
