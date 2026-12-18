import "./no-float.js";
import { readPx } from "./pixels.js";
import { createStage } from "../../../src/index.js";
const q = new URLSearchParams(location.search);
/** A grade that leaves the light alone: no curve, no vignette, no grain, no bloom. */
const IDENTITY = { tone: "none", vignette: 0, grain: 0, bloom: { strength: 0 } };
const DUR = q.has("long") ? 20 : 0.4;
function sheetFor(id) {
    const cue = (cid, ease = "linear") => ({ id: cid, role: "lead", start: 0, dur: DUR, ease, src: "test", motion: "m", rel: "none" });
    return {
        scene: id,
        beats: [
            { id: "one", drive: "time", hold: 0.1, cues: [cue("fade")] },
            { id: "two", drive: "time", hold: 0.1, cues: [cue("late")] },
        ],
    };
}
const log = {
    /** Per view: what the scene saw in its latest update. */
    k: {},
    late: {},
    reduced: {},
    beat: {},
    pointer: [],
};
function scene(id, base) {
    return {
        id,
        cost: "light",
        sheet: sheetFor(id),
        create(ctx) {
            const THREE = ctx.THREE;
            const sc = new THREE.Scene();
            const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2);
            camera.position.z = 1;
            const mat = new THREE.MeshBasicMaterial();
            sc.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat));
            return {
                update(s) {
                    s.grade(IDENTITY);
                    log.k[id] = s.k("fade");
                    log.late[id] = s.k("late");
                    log.reduced[id] = s.reduced;
                    log.beat[id] = s.beat;
                    // The idle shimmer moves with the page clock, and stops under reduced motion.
                    const shimmer = s.reduced ? 0 : 1;
                    mat.color.setRGB(base + 0.3 * shimmer * Math.sin(s.t * 6), 0.2 + 0.4 * s.k("fade") + 0.2 * s.k("late"), base + 0.3 * shimmer * Math.cos(s.t * 6));
                },
                render(target) {
                    ctx.renderer.setRenderTarget(target);
                    ctx.renderer.render(sc, camera);
                },
                pointer(e) {
                    log.pointer.push({ id, e });
                    return e.kind === "move" ? { cursor: "grab" } : undefined;
                },
                dispose() {
                    mat.dispose();
                },
            };
        },
    };
}
const stage = createStage({ headless: q.has("headless"), ...(q.has("hold") && { holds: [{ when: [{ flag: "freeze", is: true }], hold: ["a"] }] }) });
if (q.has("pulse"))
    document.body.classList.add("pulse");
const a = document.getElementById("a");
const b = document.getElementById("b");
stage.view(a, scene("a", 0.4));
stage.view(b, scene("b", 0.4));
// The film: a page player with no view, and a CSS animation bound to its cue.
const film = stage.player({
    scene: "film",
    beats: [{ id: "run", drive: "time", cues: [{ id: "slide", role: "lead", start: 0, dur: 100, ease: "linear", src: "test", motion: "m", rel: "none" }] }],
});
stage.bindAnimations(document.getElementById("animroot"), "film", "slide");
if (q.has("bind")) {
    const cap = document.getElementById("cap");
    stage.bind(cap, "a", "fade", (el, v) => {
        el.style.opacity = String(v);
    });
    // The box of b moves by a transform the page writes each frame.
    stage.bind(b, "a", "fade", (el, v) => {
        el.style.transform = `scale(${1 + 0.5 * v})`;
    });
}
const canvas = stage.renderer.domElement;
/** The drawing buffer at a CSS point as [r, g, b, a], premultiplied, 0 to 255. */
function px(x, y) {
    const gl = stage.renderer.getContext();
    return readPx(gl, canvas, x, y);
}
window["__fx"] = { stage, log, px, film };
