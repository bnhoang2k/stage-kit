import { createStage } from "../../../src/index.js";
import { drawCopy } from "../../../src/stage/copy.js";
const q = new URLSearchParams(location.search);
const count = { frames: 0, draws: 0, frameAt: [] };
// The kit asks for frames through the gate's original when there is one, else through the window's.
const holder = (window.__stageOriginals ?? window);
const raf = holder.requestAnimationFrame.bind(window);
holder.requestAnimationFrame = (cb) => raf((ts) => {
    count.frames++;
    count.frameAt.push(ts);
    cb(ts);
});
const gl2 = WebGL2RenderingContext.prototype;
for (const name of ["drawArrays", "drawElements", "drawArraysInstanced", "drawElementsInstanced", "drawRangeElements", "blitFramebuffer"]) {
    const real = gl2[name];
    gl2[name] = function (...a) {
        count.draws++;
        return real.apply(this, a);
    };
}
const CUE = { role: "lead", start: 0, dur: 0.3, ease: "linear", motion: "nothing moves on screen", rel: "none", src: "test fixture: idle.html" };
const sheet = q.has("hold")
    ? { scene: "a", beats: [{ id: "one", drive: "time", hold: 0.6, cues: [{ ...CUE, id: "one" }] }, { id: "two", drive: "time", cues: [{ ...CUE, id: "two" }] }] }
    : { scene: "a", beats: [{ id: "only", drive: "time", cues: [{ ...CUE, id: "only" }] }] };
let open = false;
const log = { renders: 0 };
const def = {
    id: "a",
    cost: "light",
    finish: "plain",
    ...(q.get("sway") === "live" && { restGrain: "live" }),
    sheet,
    create(ctx) {
        const THREE = ctx.THREE;
        const scene = new THREE.Scene();
        const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2);
        camera.position.z = 1;
        const mat = new THREE.MeshBasicMaterial({ color: 0xc04020 });
        scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat));
        let drawn = null;
        return {
            reset() {
                drawn = null;
            },
            update() {
                if (q.has("sway"))
                    return { rest: true };
                if (q.has("move"))
                    return undefined;
                if (q.has("glide") && window.__gliding !== false) {
                    const until = performance.now() + Number(q.get("glide")); // motion-kit:not-motion
                    while (performance.now() < until) {
                        // A slow move frame, on purpose.
                    }
                    return undefined;
                }
                return drawn === open ? { same: true } : undefined;
            },
            render(target) {
                mat.color.set(open ? 0x40c040 : 0xc04020);
                drawn = open;
                log.renders++;
                ctx.renderer.setRenderTarget(target);
                ctx.renderer.render(scene, camera);
            },
            dispose() {
                mat.dispose();
            },
        };
    },
};
const stage = createStage({ headless: q.has("headless"), ...(q.has("glide") && { moveScale: 0.5 }) });
const el = document.getElementById("a");
let made = null;
const view = stage.view(el, {
    ...def,
    create(ctx) {
        const scene = def.create(ctx);
        made = { ctx, scene };
        return scene;
    },
});
if (q.has("handoff") && made !== null) {
    const { ctx, scene } = made;
    const cut = {
        id: "cut",
        dur: 0.2,
        create: (c) => ({ render: ({ A, B, out }) => drawCopy(c.renderer, B ?? A, out) }),
    };
    void stage.handoff(view, { kind: "scene", scene: def.create(ctx) }, { kind: "scene", scene }, cut);
}
stage.onFlag("open", (v) => {
    open = v;
});
const hooked = { steps: 0 };
if (q.has("player")) {
    const rest = q.get("player") === "rest";
    stage.player({ scene: "film", beats: [{ id: "only", drive: "step", cues: [{ ...CUE, id: "film" }] }] }, { step: () => void hooked.steps++, ...(rest && { rest: () => true }) });
}
window.__fx = { stage, view, count, log, hooked, el };
