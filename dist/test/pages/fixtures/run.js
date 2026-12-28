import { readPx } from "./pixels.js";
import { createStage, crossfade } from "../../../src/index.js";
const q = new URLSearchParams(location.search);
if (q.has("near"))
    document.body.classList.add("near");
/**
 * `enter`: the progress each update of the end side got. `renders`: each scene's draws. `passes`: the hand-off's own draws. `late`: draws of a scene
 * that was disposed. `made`: how often the view made its scene.
 */
const fx = { busy: true, enter: [], renders: { top: 0, red: 0, end: 0 }, passes: 0, late: 0, made: 0 };
function plane(id, ctx, hex, corner) {
    const THREE = ctx.THREE;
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
    let drawn = null;
    const made = {
        colour: mat.color,
        gone: false,
        reset() {
            drawn = null;
        },
        enter(p) {
            if (id === "end")
                fx.enter.push(p);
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
        render(target) {
            fx.renders[id] = (fx.renders[id] ?? 0) + 1;
            if (made.gone)
                fx.late++;
            drawn = mat.color.getHexString();
            if (corner)
                seen.color.copy(corner());
            if (own) {
                ctx.renderer.setRenderTarget(own);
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
const at = (id) => document.getElementById(id);
const sheet = (scene) => ({ scene, beats: [{ id: "only", drive: "step", cues: [] }] });
stage.view(at("top"), { id: "top", cost: "light", finish: "bypass", sheet: sheet("top"), create: (c) => plane("top", c, 0x808080) });
let ctx = null;
let end = null;
const view = stage.view(at("run"), {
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
const c = ctx;
const live = end;
const red = plane("red", c, 0xff0000, () => live.colour);
const def = {
    id: "crossfade",
    dur: Number(q.get("dur") ?? 1),
    create(cx) {
        const inner = crossfade.create(cx);
        return { render: (a) => (fx.passes++, inner.render(a)) };
    },
};
let painted = false;
const run = stage.handoff(view, { kind: "scene", scene: red }, { kind: "scene", scene: live }, def);
window.__fx = Object.assign(fx, {
    stage,
    view,
    run,
    /** Changes the colour of the end side, as the page last knew it. The flag wakes a stage that sleeps. */
    paint(hex) {
        live.colour.setHex(hex);
        stage.setFlag("painted", (painted = !painted));
    },
    px: (x, y) => readPx(stage.renderer.getContext(), stage.renderer.domElement, x, y),
    textures: () => stage.renderer.info.memory.textures,
    /** Loses the graphics context and gives it back; resolves once the stage has drawn again. */
    lose: () => new Promise((resolve, reject) => {
        const canvas = stage.renderer.domElement;
        const ext = canvas.getContext("webgl2")?.getExtension("WEBGL_lose_context");
        if (!ext)
            return reject(new Error("WEBGL_lose_context is missing"));
        // The browser allows restoreContext only after the lost event has finished dispatching.
        canvas.addEventListener("webglcontextlost", () => setTimeout(() => ext.restoreContext(), 0), { once: true }); // motion-kit:not-motion
        canvas.addEventListener("webglcontextrestored", () => requestAnimationFrame(() => requestAnimationFrame(() => resolve())), { once: true }); // motion-kit:not-motion
        ext.loseContext();
    }),
});
