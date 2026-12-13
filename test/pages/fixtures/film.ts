// Fixture for the film tests (Stage.film). One view, "letter", whose run is a hand-off (8 s in the tests) from a flat room (A) to a small town (B): a
// quad that moves and changes colour with the run's time, and from 1.5 s a lit sphere (a second shader program, so the sidecar's warm list
// holds two moments). The picture is a pure function of the run's time, so it can be recorded through the stage's seek.
// Query flags: ?headless, ?seek, ?stage-test (the film is off under each; the recorder uses all three), ?nowebgl2 (getContext("webgl2")
// gives null), ?code=<x> (the page's own checksum, so a sidecar from other code reads as stale), ?src=<path> (the video's path, so a
// missing video can be tested), ?burn=<n> (n loops of busy work in every live update, a slow machine), ?take=<s> (the run's length), ?nofallback (no `filmFallback` option),
// ?failswap (the town's first draw in state "live" throws, once: the swap's frame fails; the page frame it threw in is kept in `__threwFrame`).
import "./no-float.js";
import { createStage, crossfade } from "../../../src/index.js";
import type { SceneInstance, StageContext } from "../../../src/index.js";
import type * as T from "three";

const q = new URLSearchParams(location.search);

// A browser with no WebGL2: the stage cannot make its renderer (the page's own patch, before the stage is made).
if (q.has("nowebgl2")) {
  const get = HTMLCanvasElement.prototype.getContext as (this: HTMLCanvasElement, id: string, o?: unknown) => unknown;
  (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = function (this: HTMLCanvasElement, id: string, o?: unknown) {
    return id === "webgl2" ? null : get.call(this, id, o);
  };
}

const TAKE = Number(q.get("take") ?? 8);
const BURN = Number(q.get("burn") ?? 0);
let failSwap = q.has("failswap");
/** What the scene drew: the run's time, the page clock and the video's time at the draw, the film's state, and the page frame it was drawn in. */
const draws: { t: number; clock: number; vt: number | null; state: string; frame: number }[] = [];
let frameNo = 0;
const count = (): void => {
  frameNo++;
  requestAnimationFrame(count);
};
requestAnimationFrame(count);

// No margin and (in the tests) a small window: the finishing pass is the size of the canvas, and a busy machine must not make live fall behind by itself.
// ?nofallback leaves out `filmFallback`: with no WebGL2 `createStage` then throws (the page keeps the error in `__threw`).
let stage!: ReturnType<typeof createStage>;
try {
  stage = createStage({ headless: q.has("headless"), margin: 0, filmFallback: !q.has("nofallback") });
} catch (e) {
  (window as unknown as { __threw: string }).__threw = e instanceof Error ? e.message : String(e);
  throw e;
}

const el = document.getElementById("letter") as HTMLElement;
const code: string | Promise<string> = q.get("code") ?? fetch("film/code.json").then((r) => r.json() as Promise<{ code: string }>).then((j) => j.code);
const film = stage.film(el, {
  sources: [
    { src: q.get("src") ?? "film/take.av1.mp4", type: 'video/mp4; codecs="av01.0.05M.08"' },
    { src: q.get("src") ?? "film/take.h264.mp4", type: 'video/mp4; codecs="avc1.640028"' },
  ],
  sidecar: "film/take.json",
  code,
});

/** The flat first room: one colour, so any seam shows against the moving side. */
function makeA(ctx: StageContext): SceneInstance {
  const THREE = ctx.THREE as typeof T;
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2);
  camera.position.z = 1;
  scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ color: new THREE.Color("#203a5a") })));
  return {
    camera,
    update() {},
    render(target) {
      ctx.renderer.setRenderTarget(target);
      ctx.renderer.render(scene, camera);
    },
    dispose() {},
  };
}

/** The town: a pure function of t. The lit sphere shows from 1.5 s, which compiles a second program. */
function makeB(ctx: StageContext): SceneInstance {
  const THREE = ctx.THREE as typeof T;
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 4);
  camera.position.z = 2;
  const quadMat = new THREE.MeshBasicMaterial({ color: new THREE.Color("#e8b068") });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.5), quadMat);
  scene.add(quad);
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.3, 16, 12), new THREE.MeshStandardMaterial({ color: new THREE.Color("#88aacc") }));
  ball.position.set(0.4, -0.3, 0);
  ball.visible = false;
  scene.add(ball);
  scene.add(new THREE.AmbientLight(0xffffff, 0.6));
  const sun = new THREE.DirectionalLight(0xffffff, 2);
  sun.position.set(1, 1, 2);
  scene.add(sun);
  let t = 0;
  let sink = 0;
  const pose = (): void => {
    quad.position.x = -0.8 + (1.6 * t) / TAKE;
    quad.position.y = 0.4 * Math.sin(t * 2);
    quadMat.color.setHSL((t / TAKE) % 1, 0.6, 0.55);
    ball.visible = t >= 1.5;
  };
  return {
    camera,
    update() {
      // A slow machine, for the tests: busy work the scene does every frame it updates.
      for (let i = 0; i < BURN; i++) sink += Math.sqrt(i);
      (window as unknown as { __sink?: number }).__sink = sink;
      pose();
    },
    enter(p) {
      t = p * TAKE;
    },
    render(target) {
      draws.push({ t, clock: stage.now(), vt: el.querySelector("video")?.currentTime ?? null, state: film.state(), frame: frameNo });
      if (failSwap && film.state() === "live") {
        failSwap = false;
        (window as unknown as { __threwFrame: number }).__threwFrame = frameNo;
        throw new Error("the fixture's planned failure at the swap");
      }
      ctx.renderer.setRenderTarget(target);
      ctx.renderer.render(scene, camera);
    },
    reset() {
      t = TAKE;
    },
    dispose() {},
  };
}

const sheet = {
  scene: "letter",
  beats: [{ id: "play", drive: "time" as const, cues: [{ id: "letter.rest", role: "lead" as const, start: 0, dur: 0.4, ease: "linear" as const, src: "test", motion: "none", rel: "none" }] }],
};
let ctx0: StageContext | null = null;
let B: SceneInstance | null = null;
const view = stage.view(el, { id: "letter", cost: "light", sheet, create: (c) => ((ctx0 = c), (B = makeB(c))) });
if (ctx0 && B) void stage.handoff(view, { kind: "scene", scene: makeA(ctx0) }, { kind: "scene", scene: B }, { ...crossfade, id: "film-through", dur: TAKE });

(window as unknown as Record<string, unknown>)["__fx"] = { stage, film, draws, frame: () => frameNo };
