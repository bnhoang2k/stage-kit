// Fixture for the hand-off tests. View h hosts the hand-off between side scenes sa (pure red) and sb (pure blue); views ra and rb
// draw the same two colours alone, as the reference for "equals A" and "equals B". The host scene of h draws green, so a view that
// snaps back to its host shows. All views use the bypass finish, so their pixels are raw (no grain, no dither) and a comparison
// needs only the 1/255 of the 8-bit canvas. Red and blue share no channel, so any residue of one side in the other is wide.
// Query flags: ?stage-test, ?headless, ?dur=<seconds> (the hand-off's dur, default 30 so a test sees it mid-run),
// ?page (the first side is the page element #pg and the def writes its p to it),
// ?grades (sa sets exposure 1, sb exposure 3), ?hostside (the second side is the host scene's own instance),
// ?bad (a second view, h2, whose hand-off throws in render),
// ?cams (each of h, sa and sb has its own camera x: 0.1, 0.2, 0.3, and logs the eye it reads from s.camera in update).
import type * as T from "three";
import "./no-float.js";
import { readPx } from "./pixels.js";
import { createStage, crossfade } from "../../../src/index.js";
import type { HandoffDef, SceneDef, SceneInstance, StageContext, ViewHandle } from "../../../src/index.js";

const q = new URLSearchParams(location.search);

const errors: string[] = [];
const origError = console.error.bind(console);
console.error = (...a: unknown[]) => {
  errors.push(a.map(String).join(" "));
  origError(...a);
};

const log = {
  updates: {} as Record<string, number>,
  resizes: {} as Record<string, number>,
  enter: {} as Record<string, number>,
  exit: {} as Record<string, number>,
  pageWrites: 0,
  eyes: {} as Record<string, number[]>,
};

/** Under ?cams: the camera x each scene id gets, so a scene can be told from another by its eye. */
const CAM_X: Record<string, number> = q.has("cams") ? { h: 0.1, sa: 0.2, sb: 0.3 } : {};

const RED = "#ff0000";
const BLUE = "#0000ff";
const GREEN = "#00ff00";

/** A solid-colour plane with a small corner quad lit at 4.0, as a scene instance. `exposure` is set in update when given. */
function makeSolid(id: string, hex: string, ctx: StageContext, exposure?: number): SceneInstance {
  const THREE = ctx.THREE as typeof T;
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2);
  camera.position.z = 1;
  camera.position.x = CAM_X[id] ?? 0;
  scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(hex) })));
  const lamp = new THREE.MeshBasicMaterial();
  lamp.color.setRGB(4, 4, 4);
  const corner = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.2), lamp);
  corner.position.set(-0.9, 0.9, 0.5);
  scene.add(corner);
  return {
    camera,
    update(s) {
      log.updates[id] = (log.updates[id] ?? 0) + 1;
      if (id in CAM_X) log.eyes[id] = [...s.camera.eye];
      if (exposure !== undefined) s.grade({ exposure });
    },
    render(target: T.WebGLRenderTarget) {
      ctx.renderer.setRenderTarget(target);
      ctx.renderer.render(scene, camera);
    },
    resize() {
      log.resizes[id] = (log.resizes[id] ?? 0) + 1;
    },
    enter(p) {
      log.enter[id] = p;
    },
    exit(p) {
      log.exit[id] = p;
    },
    dispose() {},
  };
}

/** A view scene for a reference view: the same plane, bypass finish. */
function reference(id: string, hex: string): SceneDef {
  return {
    id,
    cost: "light",
    finish: "bypass",
    sheet: { scene: id, beats: [{ id: "only", drive: "step", cues: [] }] },
    create: (ctx) => makeSolid("ref-" + id, hex, ctx),
  };
}

let hostCtx: StageContext | null = null;
let hostInst: SceneInstance | null = null;
// The host view's own scene is green. Two step beats, so a queued press shows as beat 1.
const host: SceneDef = {
  id: "h",
  cost: "light",
  finish: "bypass",
  sheet: {
    scene: "h",
    beats: [
      { id: "first", drive: "step", cues: [] },
      { id: "second", drive: "step", cues: [] },
    ],
  },
  create(ctx) {
    hostCtx = ctx;
    hostInst = makeSolid("h", GREEN, ctx);
    return hostInst;
  },
};

const stage = createStage({ headless: q.has("headless") });
const handles: Record<string, ViewHandle> = {};
const views: [string, SceneDef][] = [["h", host], ["ra", reference("ra", RED)], ["rb", reference("rb", BLUE)]];
if (q.has("bad")) views.push(["h2", reference("h2", GREEN)]);
for (const [id, def] of views) {
  const el = document.getElementById(id);
  if (el) handles[id] = stage.view(el, def);
}
if (!hostCtx || !hostInst) throw new Error("the host view was not built");
const ctx0: StageContext = hostCtx;

const grades = q.has("grades");
const sa = makeSolid("sa", RED, ctx0, grades ? 1 : undefined);
const sb = makeSolid("sb", BLUE, ctx0, grades ? 3 : undefined);
const pg = document.getElementById("pg") as HTMLElement;

const dur = Number(q.get("dur") ?? 30);
let def: HandoffDef = { ...crossfade, dur };
if (q.has("page")) {
  def = {
    id: "page-handoff",
    dur,
    create(ctx) {
      const inner = crossfade.create(ctx);
      return {
        render: inner.render,
        page(p, a) {
          if (a.kind !== "page") return;
          a.el.dataset["p"] = String(p);
          a.el.style.opacity = String(1 - p);
          log.pageWrites++;
        },
      };
    },
  };
}
const from = q.has("page") ? ({ kind: "page", el: pg } as const) : ({ kind: "scene", scene: sa } as const);
const to = q.has("hostside") ? ({ kind: "scene", scene: hostInst } as const) : ({ kind: "scene", scene: sb } as const);
let ho = stage.handoff(handles["h"] as ViewHandle, from, to, def);

// A hand-off whose render throws, on its own view.
if (q.has("bad") && handles["h2"]) {
  const bad: HandoffDef = {
    id: "bad",
    dur: 30,
    create: () => ({
      render() {
        throw new Error("planted hand-off failure");
      },
    }),
  };
  stage.handoff(handles["h2"], { kind: "scene", scene: makeSolid("bad-a", RED, ctx0) }, { kind: "scene", scene: makeSolid("bad-b", BLUE, ctx0) }, bad);
}

/**
 * Starts another run on view h. "swap" runs B to A with the same two instances (each side is inherited);
 * "fresh" makes two new scene instances, so the old run's targets must be freed.
 */
function rerun(kind: "swap" | "fresh"): void {
  if (kind === "swap") ho = stage.handoff(handles["h"] as ViewHandle, { kind: "scene", scene: sb }, { kind: "scene", scene: sa }, def);
  else ho = stage.handoff(handles["h"] as ViewHandle, { kind: "scene", scene: makeSolid("f1", RED, ctx0) }, { kind: "scene", scene: makeSolid("f2", BLUE, ctx0) }, def);
}

const canvas = stage.renderer.domElement;

/** The drawing buffer at a CSS point as [r, g, b, a], 0 to 255. */
function px(x: number, y: number): number[] {
  const gl = stage.renderer.getContext();
  return readPx(gl, canvas, x, y);
}

(window as unknown as Record<string, unknown>)["__fx"] = {
  stage,
  handles,
  get ho() {
    return ho;
  },
  rerun,
  log,
  errors,
  px,
  canvas,
  pg,
};
