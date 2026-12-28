// Fixture for the probe walk's ends: a view "odd" that a walk may have trouble with, beside a plain view "ok" that it can walk. Beats are as short as a
// beat can be, unless a switch says otherwise.
// Not to be walked. ?scroll: "odd" starts on a scroll beat that nothing moves. ?held: the scheduler holds it for good. ?fail: its scene throws as it is
// made. ?load: its scene never finishes loading. ?gone: it stands far below, and the page takes it away while the walk is on "ok", which stands first.
// ?calm: the page asks for reduced motion, so every beat ends at once. ?none: the page has a stage and no view.
// To be walked. ?turn: it is held while "ok" plays a beat of 1 s and its hold of 3 s. ?after: the same with a beat of 6 s. ?done: it is held once it has
// played, while the walk is on "ok", which stands first. ?eased: a scroll beat the page eases to its end. ?eased=on: and goes on from. ?eased=short: and stops
// a rounding step short of. ?intro: the page takes it away once it has played. ?mid: an input beat of 2 s, pressed by the recorded log and then held, as ?after,
// before a third of it has played. ?touch: the recorded log holds pointer events for "odd" (?mid has them too). `window.oddSaw`: the pointer events its scene
// got, how many of them while it was held, and how far its beat came.
import type * as T from "three";
import { createStage } from "../../../src/index.js";
import type { Beat, SceneDef, SceneInstance, StageContext, ViewHandle } from "../../../src/index.js";

const q = new URLSearchParams(location.search);
const stage = createStage({ holds: [{ when: [{ flag: "wait", is: true }], hold: ["odd"] }] });

/** The scheduler holds "odd" now. */
let waits = false;
const wait = (on: boolean): void => void ((waits = on), stage.setFlag("wait", on));

const short: Beat = { id: "only", drive: "time", dur: 0.05, hold: 0, cues: [] };

/** What "odd" saw of the walk. */
const saw = { pointers: 0, held: 0, p: 0 };
Object.assign(window, { oddSaw: saw });

function empty(ctx: StageContext, watch?: typeof saw): SceneInstance {
  const THREE = ctx.THREE as typeof T;
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2);
  return {
    update: (s) => void (watch && (watch.p = s.p[0] ?? 0)),
    pointer: () => void (watch && (watch.pointers++, (watch.held += Number(waits)))),
    render(target) {
      ctx.renderer.setRenderTarget(target);
      ctx.renderer.render(scene, camera);
    },
    dispose: () => undefined,
  };
}

function view(id: string, beats: Beat[], create: SceneDef["create"]): ViewHandle {
  return stage.view(document.getElementById(id) as HTMLElement, { id, cost: "light", sheet: { scene: id, beats }, create });
}

/** Calls `each` on every browser frame until it answers true. */
function until(each: () => boolean): void {
  const loop = (): void => void (each() || requestAnimationFrame(loop)); // motion-kit:not-motion
  requestAnimationFrame(loop); // motion-kit:not-motion
}

if (!q.has("none")) {
  const scroll: Beat = { id: "read", drive: "scroll", cues: [] };
  if (["held", "turn", "after"].some((k) => q.has(k))) wait(true);
  if (q.has("calm")) document.documentElement.dataset["motion"] = "reduced";
  const addOdd = (): ViewHandle =>
    view("odd", q.has("scroll") || q.get("eased") === "on" ? [scroll, short] : q.has("eased") ? [scroll] : q.has("intro") ? [{ ...short, dur: 1 }] : q.has("mid") ? [{ id: "press", drive: "input", dur: 2, cues: [] }] : [short], (ctx) => {
      if (q.has("fail")) throw new Error("planted failure");
      return q.has("load") ? new Promise<SceneInstance>(() => undefined) : empty(ctx, saw);
    });
  // The walk takes the views in the page's order. ?done: "odd" shows at load, and "ok" is walked before it. ?gone: so it is, and "odd" never shows.
  if (q.has("done") || q.has("gone")) {
    const el = document.getElementById("odd") as HTMLElement;
    el.style.top = q.has("done") ? "20px" : "3000px";
    document.getElementById("ok")?.after(el);
  }
  const odd = addOdd();
  const ok = view("ok", q.has("turn") || q.has("after") || q.has("mid") ? [{ id: "long", drive: "time", dur: q.has("turn") ? 1 : 6, cues: [] }, short] : q.has("done") || q.has("gone") ? [{ ...short, dur: 2 }] : [short], empty);
  if (q.has("mid") || q.has("touch")) {
    (window as unknown as { __stage: { input(events: unknown[]): void } }).__stage.input([
      { t: 0, view: "odd", e: { type: "down", x: 5, y: 5 } },
      { t: 0.1, view: "odd", e: { type: "up", x: 5, y: 5 } },
      ...(q.has("mid") ? [{ t: 0.2, kind: "input", owner: "odd" }] : []),
    ]);
  }
  if (q.has("mid")) {
    until(() => (odd.clock.p[0] ?? 0) > 0 && (wait(true), true));
  }
  if (q.has("gone")) until(() => (ok.clock.p[0] ?? 0) > 0.5 && (odd.dispose(), true));
  if (q.has("turn") || q.has("after") || q.has("mid")) until(() => ok.clock.beat > 0 && (wait(false), true));
  if (q.has("done")) until(() => (odd.clock.p[0] ?? 0) >= 1 && (wait(true), true));
  if (q.has("intro")) until(() => (odd.clock.p[0] ?? 0) >= 1 && (odd.dispose(), true));
  if (q.has("eased")) {
    let want = 0;
    let now = 0;
    addEventListener("scroll", () => (want = 1), { once: true });
    until(() => {
      now += (want - now) * 0.15;
      if (want - now < (q.get("eased") === "short" ? 1e-9 : 0.002)) now = q.get("eased") === "short" ? want - Number.EPSILON : want;
      odd.clock.scroll(now);
      if (now < 1 - Number.EPSILON) return false;
      if (q.get("eased") === "on") odd.clock.advance();
      return true;
    });
  }
}
