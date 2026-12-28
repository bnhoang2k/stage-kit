// Fixture for stage-ends.test.ts: how things end and start again (a film, a view, a warm-up, a seek, a lost context), one small view "a".
// The scene draws one number from `ctx.random` in `create`, and one in its first update after `create` and after each `reset`, as a swarm that is built
// by its first update does. Its colour follows that number, `s.t` and how many updates it has had since, so its picture tells its state.
// `__fx.log` holds what the stage asked of each scene, in order. An update with the step of a warm-up is logged as "warm".
// Query flags: ?still (the scene answers `same` once drawn), ?far (the view starts 1300 px down: near, and off an 800 px window), ?beats=<n> (n beats
// of 100 s, so a warm-up takes 2n frames), ?dash (the page scrolls to the view as its first moment is drawn), ?moments=<n> (the scene lists n moments, each with a material of its own that later shows in play), ?async
// (its `create` draws once, waits 300 ms and draws again), ?held (view "a" is held until the flag "go"), ?player=<s> (a page player "p" with one
// beat of that length, its cue bound to the caption), ?late (the page's commit fades the placeholder right after the step in which the player ends),
// ?handoff=<s> (the view's picture is a hand-off of that length, else 1 s, from a second scene, which draws from the same stream), ?arriving (the view
// declares that hand-off as its entry, so it is warmed with it), ?dice (the scene's `reset` draws a number), ?swarm (each update
// draws a number of its own), ?nofilm (no WebGL2).
import type * as T from "three";
import { createStage } from "../../../src/index.js";
import type { CueSheet, HandoffDef, SceneInstance, StageContext, Target, ViewHandle } from "../../../src/index.js";
import { drawCopy } from "../../../src/stage/copy.js";
import { WARM_DT } from "../../../src/stage/warm.js";

const q = new URLSearchParams(location.search);
if (q.has("nofilm")) {
  const get = HTMLCanvasElement.prototype.getContext as (this: HTMLCanvasElement, id: string, o?: unknown) => unknown;
  (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = function (this: HTMLCanvasElement, id: string, o?: unknown) {
    return id === "webgl2" ? null : get.call(this, id, o);
  };
}

const at = (id: string): HTMLElement => document.getElementById(id) as HTMLElement;
const el = at("a");
if (q.has("far")) el.style.top = "1300px";

type Line = { what: "create" | "update" | "warm" | "render" | "moment" | "reset"; scene: string; n: number };
const log: Line[] = [];

const cue = (id: string, dur: number) => ({ id, role: "lead", start: 0, dur, ease: "linear", motion: "the colour moves", rel: "none", src: "test fixture: ends.html" }) as const;
const sheetOf = (scene: string): CueSheet => {
  const n = Number(q.get("beats") ?? 0);
  if (n > 0) return { scene, beats: Array.from({ length: n }, (_, i) => ({ id: `b${i}`, drive: "time" as const, cues: [cue(`${scene}.b${i}`, 100)] })) };
  return { scene, beats: [{ id: "only", drive: "time", cues: [cue(`${scene}.only`, 0.3)] }] };
};

/** The late pictures of the scene: while above 0, that many of its own materials show in play. */
let shown = 0;

function make(ctx: StageContext, name: string, moments = 0): SceneInstance {
  const THREE = ctx.THREE as typeof T;
  const world = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2);
  camera.position.z = 1;
  const mat = new THREE.MeshBasicMaterial();
  world.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat));
  // Each a program of its own.
  const late = Array.from({ length: moments }, (_, i) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.2), new THREE.ShaderMaterial({ fragmentShader: `void main() { gl_FragColor = vec4(${(i + 1).toFixed(1)} / 9.0, 0.0, 1.0, 1.0); }` }));
    m.position.set(-0.8 + 0.3 * i, 0, 0.5);
    m.visible = false;
    world.add(m);
    return m;
  });
  const draw = (target: Target): void => {
    ctx.renderer.setRenderTarget(target);
    ctx.renderer.render(world, camera);
  };
  let own: number | null = null;
  let steps = 0;
  let drawn = false;
  return {
    warm: late.map((m, i) => ({
      id: `m${i}`,
      draw(target: Target) {
        log.push({ what: "moment", scene: name, n: i });
        if (q.has("dash") && scrollY === 0) scrollTo({ top: 1000, behavior: "instant" });
        m.visible = true;
        draw(target);
        m.visible = false;
      },
    })),
    reset() {
      own = null;
      steps = 0;
      drawn = false;
      log.push({ what: "reset", scene: name, n: q.has("dice") ? ctx.random() : 0 });
    },
    update(s) {
      if (own === null || q.has("swarm")) own = ctx.random();
      steps++;
      log.push({ what: s.dt === WARM_DT ? "warm" : "update", scene: name, n: own });
      late.forEach((m, i) => (m.visible = i < shown));
      if (q.has("still")) {
        mat.color.setRGB(own, 0.5, 0.5);
        return drawn ? { same: true } : undefined;
      }
      mat.color.setRGB(own, s.t % 1, (steps % 16) / 16);
      return undefined;
    },
    render(target) {
      drawn = true;
      log.push({ what: "render", scene: name, n: 0 });
      draw(target);
    },
    pointer: (e) => (e.kind === "down" ? { capture: true, cursor: "grabbing" } : { cursor: "grab" }),
    dispose() {
      mat.dispose();
    },
  };
}

const born = (ctx: StageContext, name: string): void => void log.push({ what: "create", scene: name, n: ctx.random() });

/** What the page's `commit` does after the step it ran, once. */
let after: (() => void) | null = null;
const stage = createStage({
  headless: q.has("headless"),
  filmFallback: true,
  ...(q.has("held") && { holds: [{ when: [{ flag: "go", is: false }], hold: ["a"] }] }),
  commit(step) {
    step();
    const then = after;
    after = null;
    then?.();
  },
});

const cut: HandoffDef = {
  id: "cut",
  dur: Number(q.get("handoff") || 1),
  create: (c) => ({ render: ({ A, B, p, out }) => drawCopy(c.renderer, p < 1 ? (A ?? B) : (B ?? A), out as T.WebGLRenderTarget) }),
};

let ctxA: StageContext | null = null;
let sceneA: SceneInstance | null = null;
function view(id = "a", place = el): ViewHandle {
  return stage.view(place, {
    id,
    cost: "light",
    finish: "bypass",
    sheet: sheetOf(id),
    create(ctx) {
      born(ctx, id);
      const moments = Number(q.get("moments") ?? 0);
      if (id === "a") ctxA = ctx;
      if (!q.has("async")) return (sceneA = make(ctx, id, moments));
      return new Promise<void>((r) => setTimeout(r, 300)).then(() => { // motion-kit:not-motion
        born(ctx, id);
        return (sceneA = make(ctx, id, moments));
      });
    },
  }, q.has("arriving") ? { arriving: { def: cut, from: { kind: "page", el: place } } } : {});
}
const a = view();

if (q.has("handoff") && ctxA && sceneA) void stage.handoff(a, { kind: "scene", scene: make(ctxA, "from") }, { kind: "scene", scene: sceneA }, cut);

const steps = { n: 0, late: false };
if (q.has("player")) {
  const p = stage.player(
    { scene: "p", beats: [{ id: "run", drive: "time", cues: [cue("p.run", Number(q.get("player")))] }] },
    {
      step() {
        steps.n++;
        if (!q.has("late") || steps.late || !p.clock.still) return;
        steps.late = true;
        after = () => (el.style.opacity = "0.5");
      },
      rest: () => true,
    },
  );
  stage.bind(at("cap"), "p", "p.run", (cap, v) => ((cap as HTMLElement).style.opacity = String(v)));
}
if (q.has("held")) stage.bind(at("cap"), "a", "a.only", (cap, v) => ((cap as HTMLElement).style.opacity = String(v)));

/** Work the page registers and lets go by hand. */
let free: (() => void) | null = null;

/** A film of one second made in the page, and the sidecar that belongs to it. `warm`: the moments to draw behind the video, one a frame. */
async function filmOf(warm: number[] = []): Promise<Parameters<typeof stage.film>[1]> {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 40;
  const g = c.getContext("2d") as CanvasRenderingContext2D;
  const rec = new MediaRecorder(c.captureStream(30), { mimeType: "video/webm;codecs=vp8" });
  const parts: Blob[] = [];
  rec.ondataavailable = (e) => parts.push(e.data);
  const done = new Promise<void>((r) => (rec.onstop = () => r()));
  rec.start();
  for (let i = 0; i < 30; i++) {
    g.fillStyle = i % 2 ? "#c04020" : "#2040c0";
    g.fillRect(0, 0, 64, 40);
    await new Promise((r) => setTimeout(r, 33)); // motion-kit:not-motion
  }
  rec.stop();
  await done;
  const side = { take: 60, fps: 30, size: { w: 64, h: 40 }, look: "take", commit: "", code: "own", warm };
  return {
    sources: [{ src: URL.createObjectURL(new Blob(parts, { type: "video/webm" })), type: "video/webm" }],
    sidecar: URL.createObjectURL(new Blob([JSON.stringify(side)], { type: "application/json" })),
    code: "own",
  };
}

(window as unknown as { __fx: unknown }).__fx = {
  stage,
  a,
  el,
  log,
  steps,
  view,
  filmOf,
  show: (n: number) => void (shown = n),
  /** A hand-off in view "a" that starts in the middle of its play, into a new scene "x". */
  intoX() {
    if (!ctxA || !sceneA) return;
    const x = make(ctxA, "x", Number(q.get("moments") ?? 0));
    void stage.handoff(a, { kind: "scene", scene: sceneA }, { kind: "scene", scene: x }, cut);
    sceneA = x;
  },
  /** A second view "b" whose picture is a hand-off out of the scene view "a" shows. */
  outOfA() {
    let ctx: StageContext | null = null;
    const b = stage.view(at("b"), { id: "b", cost: "light", finish: "bypass", sheet: sheetOf("b"), create: (c) => ((ctx = c), make(c, "b")) });
    if (ctx && sceneA) void stage.handoff(b, { kind: "scene", scene: sceneA }, { kind: "scene", scene: make(ctx, "to") }, { ...cut, id: "out" });
  },
  wait: () => stage.pending(new Promise<void>((r) => (free = r)), "the test's work"),
  free: () => free?.(),
};
