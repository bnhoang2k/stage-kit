import "./no-float.js";
import { readPx } from "./pixels.js";
import { createStage, crossfade } from "../../../src/index.js";
const q = new URLSearchParams(location.search);
const errors = [];
const origError = console.error.bind(console);
console.error = (...a) => {
    errors.push(a.map(String).join(" "));
    origError(...a);
};
const log = {
    updates: {},
    resizes: {},
    enter: {},
    exit: {},
    pageWrites: 0,
    eyes: {},
};
/** Under ?cams: the camera x each scene id gets, so a scene can be told from another by its eye. */
const CAM_X = q.has("cams") ? { h: 0.1, sa: 0.2, sb: 0.3 } : {};
const RED = "#ff0000";
const BLUE = "#0000ff";
const GREEN = "#00ff00";
/** A solid-colour plane with a small corner quad lit at 4.0, as a scene instance. `exposure` is set in update when given. */
function makeSolid(id, hex, ctx, exposure) {
    const THREE = ctx.THREE;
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
            if (id in CAM_X)
                log.eyes[id] = [...s.camera.eye];
            if (exposure !== undefined)
                s.grade({ exposure });
        },
        render(target) {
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
        dispose() { },
    };
}
/** A view scene for a reference view: the same plane, bypass finish. */
function reference(id, hex) {
    return {
        id,
        cost: "light",
        finish: "bypass",
        sheet: { scene: id, beats: [{ id: "only", drive: "step", cues: [] }] },
        create: (ctx) => makeSolid("ref-" + id, hex, ctx),
    };
}
let hostCtx = null;
let hostInst = null;
// The host view's own scene is green. Two step beats, so a queued press shows as beat 1.
const host = {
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
const handles = {};
const views = [["h", host], ["ra", reference("ra", RED)], ["rb", reference("rb", BLUE)]];
if (q.has("bad"))
    views.push(["h2", reference("h2", GREEN)]);
for (const [id, def] of views) {
    const el = document.getElementById(id);
    if (el)
        handles[id] = stage.view(el, def);
}
if (!hostCtx || !hostInst)
    throw new Error("the host view was not built");
const ctx0 = hostCtx;
const grades = q.has("grades");
const sa = makeSolid("sa", RED, ctx0, grades ? 1 : undefined);
const sb = makeSolid("sb", BLUE, ctx0, grades ? 3 : undefined);
const pg = document.getElementById("pg");
const dur = Number(q.get("dur") ?? 30);
let def = { ...crossfade, dur };
if (q.has("page")) {
    def = {
        id: "page-handoff",
        dur,
        create(ctx) {
            const inner = crossfade.create(ctx);
            return {
                render: inner.render,
                page(p, a) {
                    if (a.kind !== "page")
                        return;
                    a.el.dataset["p"] = String(p);
                    a.el.style.opacity = String(1 - p);
                    log.pageWrites++;
                },
            };
        },
    };
}
const from = q.has("page") ? { kind: "page", el: pg } : { kind: "scene", scene: sa };
const to = q.has("hostside") ? { kind: "scene", scene: hostInst } : { kind: "scene", scene: sb };
let ho = stage.handoff(handles["h"], from, to, def);
// A hand-off whose render throws, on its own view.
if (q.has("bad") && handles["h2"]) {
    const bad = {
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
function rerun(kind) {
    if (kind === "swap")
        ho = stage.handoff(handles["h"], { kind: "scene", scene: sb }, { kind: "scene", scene: sa }, def);
    else
        ho = stage.handoff(handles["h"], { kind: "scene", scene: makeSolid("f1", RED, ctx0) }, { kind: "scene", scene: makeSolid("f2", BLUE, ctx0) }, def);
}
const canvas = stage.renderer.domElement;
/** The drawing buffer at a CSS point as [r, g, b, a], 0 to 255. */
function px(x, y) {
    const gl = stage.renderer.getContext();
    return readPx(gl, canvas, x, y);
}
window["__fx"] = {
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
