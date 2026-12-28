// Fixture for the warm-up, parking and governor tests. Three views: `anchor` (always on screen), `raw` (bypass finish, a solid colour) and
// `lit` (far down the page: a lit, shadowed scene with a standard material, a physical material that shows in the second beat, and a
// shadow-map type it sets every call).
// Query flags: ?stage-test, ?headless, ?live-sched (the three under test),
// ?arrive (`lit` declares its entry transition: a crossfade from a scene `fromScene`; without it warm-up draws no hand-off),
// ?arrive-live (as ?arrive, but the from scene is the scene of a second view, `other`, far down the page where nothing else calls it:
// `fx.fromCalls` then counts only what warm-up asked of it),
// ?enter-mat (`lit` builds a new material in `enter`, which only a hand-off calls),
// ?ho (a view `ho`, near the window and off it, runs a hand-off between two side scenes that log their `resize` and `reset`),
// ?slow=<ms> (`anchor` busy-waits that long in every update, so the governor sees slow frames),
// ?deny-mid (the page's own scheduler denies `lit` a build while its flag `busy` is true; `lit`'s first warm draw sets it, as a section's play
// starting part-way through a near view's warm-up does, and `fx.busy(false)` clears it).
// ?movescale=<n> (the stage's `moveScale`), ?still (the plain views answer `same` while `window.__still` is true, and nothing while it is
// false: a move), ?shaders=off (the stage's `checkShaderErrors: false`).
// ?maxratio=<n> (`lit` declares `maxRatio: n`): `fx.lit` keeps the size of the last warm-up target `lit` drew into, its camera's `dpr` and
// `ctx.pixelRatio()` at each draw.
import type * as T from "three";
import "./no-float.js";
import { readPx } from "./pixels.js";
import { createScheduler, createStage, crossfade } from "../../../src/index.js";
import type { SceneDef, SceneInstance, StageContext } from "../../../src/index.js";

const q = new URLSearchParams(location.search);
const slowMs = Number(q.get("slow") ?? 0);
const stillMode = q.has("still");
const denyMid = q.has("deny-mid");
/** ?deny-mid: a build of `lit` is denied while `busy` is true (a test rule, as a section's play denies the builds of the views near it). */
const sched = denyMid ? createScheduler({ admissions: [{ kind: "build", when: [{ flag: "busy", is: true }], deny: ["lit"] }] }) : null;

const errors: string[] = [];
const origError = console.error.bind(console);
console.error = (...a: unknown[]) => {
  errors.push(a.map(String).join(" "));
  origError(...a);
};

const cue = (id: string, dur: number) => ({ id, role: "lead" as const, start: 0, dur, ease: "linear" as const, src: "test", motion: "m", rel: "none" });

/**
 * rAF timestamps, so a stalled frame shows as a long interval. The count is how many frames the recorder has seen. `drew[k]`: the stage ran a
 * frame in interval k (`__stage.frames()` moved by the next record), so a test can leave out the frames it slept through.
 */
const frames = { intervals: [] as number[], drew: [] as boolean[], n: 0, last: 0, count: 0 };
const stageFrames = (): number => (window as unknown as { __stage?: { frames(): number } }).__stage?.frames() ?? 0;
const record = (t: number): void => {
  const c = stageFrames();
  if (frames.n > 0) {
    frames.intervals.push(t - frames.last);
    frames.drew.push(c !== frames.count);
  }
  frames.count = c;
  frames.last = t;
  frames.n++;
  requestAnimationFrame(record); // motion-kit:not-motion
};
requestAnimationFrame(record); // motion-kit:not-motion

const fx = {
  frames,
  /** The recorder's frame count when `lit` first drew a live frame, or -1. */
  firstLiveAt: -1,
  /** Draws of `lit` that were warm-up draws. */
  warmDraws: 0,
  liveDraws: 0,
  /** The state of `lit` at its first live render. */
  firstLive: null as { counter: number; y: number } | null,
  warmUpdates: {} as Record<string, number>,
  /** ?slow: each live update of `anchor`: its frame's rAF timestamp, so two of them are apart by the length the governor reads, and its render scale. */
  scales: [] as { at: number; q: number }[],
  /** What the side scenes of `ho` were asked: the boxes they were sized to, and how many resets. */
  ho: { resizes: [] as { w: number; h: number }[], resets: 0 },
  /** The calls the scene of `other` got. */
  fromCalls: { resize: 0, exit: 0, enter: 0, update: 0, render: 0, reset: 0 },
  runArrive: (): void => undefined,
  /** What `lit` read at its draws: the last warm-up target's size, and its camera's `dpr` and `ctx.pixelRatio()` at warm and live draws. */
  lit: { warmTarget: null as { w: number; h: number } | null, warmDpr: 0, liveDpr: 0, ratio: 0 },
  /** ?deny-mid: sets the flag that denies `lit` a build. */
  busy: (v: boolean): void => sched?.setFlag("busy", v),
  errors,
};
(window as unknown as { __fx: typeof fx }).__fx = fx;

function plain(id: string, hex: string, bypass: boolean): SceneDef {
  return {
    id,
    cost: "light",
    ...(bypass && { finish: "bypass" as const }),
    sheet: { scene: id, beats: [{ id: "only", drive: "time", cues: [cue("only", 100)] }] },
    create(ctx: StageContext) {
      ctx0 ??= ctx;
      const THREE = ctx.THREE as typeof T;
      const scene = new THREE.Scene();
      const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2);
      camera.position.z = 1;
      const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(hex) });
      scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat));
      return {
        update(s) {
          if (s.dt < 1e-3) fx.warmUpdates[id] = (fx.warmUpdates[id] ?? 0) + 1;
          if (stillMode && (window as unknown as { __still?: boolean }).__still === true) return { same: true };
          if (id === "anchor" && slowMs > 0) {
            if (s.dt >= 1e-3) fx.scales.push({ at: frames.last, q: s.q });
            const until = performance.now() + slowMs; // motion-kit:not-motion
            while (performance.now() < until) {
              // A slow frame, on purpose.
            }
          }
        },
        render(target: T.WebGLRenderTarget) {
          ctx.renderer.setRenderTarget(target);
          ctx.renderer.render(scene, camera);
        },
        dispose() {
          mat.dispose();
        },
      };
    },
  };
}

function lit(): SceneDef {
  return {
    id: "lit",
    cost: "light",
    ...(q.has("maxratio") && { maxRatio: Number(q.get("maxratio")) }),
    sheet: {
      scene: "lit",
      beats: [
        { id: "first", drive: "time", cues: [cue("first", 100)] },
        { id: "second", drive: "time", cues: [cue("second", 100)] },
      ],
    },
    create(ctx: StageContext) {
      ctx0 ??= ctx;
      const THREE = ctx.THREE as typeof T;
      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(40, 1.5, 0.1, 50);
      camera.position.set(0, 2, 6);
      camera.lookAt(0, 0.5, 0);
      const light = new THREE.DirectionalLight(0xffffff, 3);
      light.position.set(3, 5, 2);
      light.castShadow = true;
      scene.add(light, new THREE.AmbientLight(0x404060, 1));
      const ground = new THREE.Mesh(new THREE.PlaneGeometry(10, 10), new THREE.MeshStandardMaterial({ color: 0x806040 }));
      ground.rotation.x = -Math.PI / 2;
      ground.receiveShadow = true;
      const ball = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), new THREE.MeshStandardMaterial({ color: 0xc04020, roughness: 0.4 }));
      ball.position.y = 1;
      ball.castShadow = true;
      // Shown only in the second beat: warm-up reaches it through the second beat's middle.
      const gem = new THREE.Mesh(new THREE.IcosahedronGeometry(0.6, 1), new THREE.MeshPhysicalMaterial({ color: 0x2080c0, clearcoat: 1 }));
      gem.position.set(1.8, 0.6, 0);
      gem.castShadow = true;
      gem.visible = false;
      scene.add(ground, ball, gem);
      let built = false;
      let live = false;
      // Live state the image depends on: advanced in every update, put back by `reset`.
      let counter = 0;
      const inst: SceneInstance = {
        enter() {
          // A material built only on entry: a hand-off's warm-up draw is the only thing before a real run that calls this.
          if (!q.has("enter-mat") || built) return;
          built = true;
          const toon = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.2, 8, 16), new THREE.MeshToonMaterial({ color: 0x40c040 }));
          toon.position.set(-1.8, 0.6, 0);
          toon.castShadow = true;
          scene.add(toon);
        },
        update(s) {
          live = s.dt >= 1e-3;
          if (!live) fx.warmUpdates["lit"] = (fx.warmUpdates["lit"] ?? 0) + 1;
          counter++;
          gem.visible = (s.p[1] ?? 0) > 0;
        },
        reset() {
          counter = 0;
        },
        render(target: T.WebGLRenderTarget, s) {
          fx.lit.ratio = ctx.pixelRatio();
          if (live) fx.lit.liveDpr = s.camera.dpr;
          else {
            fx.lit.warmTarget = { w: target.width, h: target.height };
            fx.lit.warmDpr = s.camera.dpr;
          }
          // Set on every call. The stage puts its own back after the call.
          ctx.renderer.shadowMap.enabled = true;
          ctx.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
          if (live) {
            fx.liveDraws++;
            if (fx.firstLiveAt < 0) fx.firstLiveAt = frames.n;
          } else {
            fx.warmDraws++;
            // ?deny-mid: the build is denied right after the warm-up's first draw.
            if (denyMid && fx.warmDraws === 1) fx.busy(true);
          }
          // The picture is a function of the live state, so equal state at the first live frame is an equal first picture.
          ball.position.y = 1 + 0.01 * counter;
          if (live && fx.firstLive === null) fx.firstLive = { counter, y: ball.position.y };
          ctx.renderer.setRenderTarget(target);
          ctx.renderer.render(scene, camera);
        },
        dispose() {
          ground.geometry.dispose();
          ball.geometry.dispose();
          gem.geometry.dispose();
        },
      };
      litInst = inst;
      return inst;
    },
  };
}

/** The instance `lit` made, for the page's own hand-off run. */
let litInst: SceneInstance | null = null;
/** The context a scene's `create` got, for side scenes the page makes itself. */
let ctx0: StageContext | null = null;

/** A side scene for a hand-off: a flat colour. `log` is told its sizes and resets when given. */
function side(hex: string, log?: typeof fx.ho): SceneInstance {
  const ctx = ctx0 as StageContext;
  const THREE = ctx.THREE as typeof T;
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2);
  camera.position.z = 1;
  const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(hex) });
  scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat));
  return {
    resize(box) {
      log?.resizes.push({ w: box.w, h: box.h });
    },
    update() {},
    render(target: T.WebGLRenderTarget) {
      ctx.renderer.setRenderTarget(target);
      ctx.renderer.render(scene, camera);
    },
    reset() {
      if (log) log.resets++;
    },
    dispose() {
      mat.dispose();
    },
  };
}

const stage = createStage({
  headless: q.has("headless"),
  ...(sched && { scheduler: sched }),
  ...(q.has("movescale") && { moveScale: Number(q.get("movescale")) }),
  ...(q.get("shaders") === "off" && { checkShaderErrors: false }),
});
(window as unknown as { __shaderChecks: () => boolean }).__shaderChecks = () => stage.renderer.debug.checkShaderErrors;
const el = (id: string): HTMLElement => document.getElementById(id) as HTMLElement;
stage.view(el("anchor"), plain("anchor", "#c04020", false));
stage.view(el("raw"), plain("raw", "#2080c0", true));
// A scene that counts every call it gets, as the scene of the view `other` (parked far down the page, so only a stray caller reaches it).
let fromInst: SceneInstance | null = null;
if (q.has("arrive-live")) {
  stage.view(el("other"), {
    id: "other",
    cost: "light",
    sheet: { scene: "other", beats: [{ id: "only", drive: "time", cues: [cue("only", 100)] }] },
    create(ctx: StageContext) {
      const inner = side("#40c040");
      const c = fx.fromCalls;
      void ctx;
      fromInst = {
        resize: (b) => (c.resize++, inner.resize?.(b)),
        exit: () => void c.exit++,
        enter: () => void c.enter++,
        update: (s) => (c.update++, inner.update(s)),
        render: (t, s) => (c.render++, inner.render(t, s)),
        reset: () => void c.reset++,
        dispose: () => inner.dispose(),
      };
      return fromInst;
    },
  });
}
// `lit` is made after `anchor`, so the side scenes below have a context to build on.
const litHandle = stage.view(
  el("lit"),
  lit(),
  q.has("arrive") || q.has("arrive-live")
    ? { arriving: { def: crossfade, from: { kind: "scene", scene: fromInst ?? side("#40c040") } } }
    : undefined,
);
// The real run of the entry transition into `lit`, with the same sides warm-up drew.
fx.runArrive = () => {
  stage.handoff(litHandle, { kind: "scene", scene: side("#40c040") }, { kind: "scene", scene: litInst as SceneInstance }, crossfade);
};
if (q.has("ho")) {
  const hoHandle = stage.view(el("ho"), plain("ho", "#808080", false));
  stage.handoff(hoHandle, { kind: "scene", scene: side("#ff0000", fx.ho) }, { kind: "scene", scene: side("#0000ff", fx.ho) }, crossfade);
}

const canvas = stage.renderer.domElement;
/** The canvas buffer at a CSS point as [r, g, b, a], 0 to 255. */
(window as unknown as { __px: (x: number, y: number) => number[] }).__px = (x, y) => {
  const gl = stage.renderer.getContext();
  return readPx(gl, canvas, x, y);
};
