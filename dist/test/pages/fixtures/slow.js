import { createStage } from "../../../src/index.js";
import { drawCopy } from "../../../src/stage/copy.js";
const q = new URLSearchParams(location.search);
const fx = { busy: true, seen: [] };
const def = {
    id: "a",
    cost: "light",
    finish: "plain",
    sheet: {
        scene: "a",
        beats: [{ id: "only", drive: "time", cues: [{ id: "only", role: "lead", start: 0, dur: 0.3, ease: "linear", motion: "nothing moves on screen", rel: "none", src: "test fixture: slow.html" }] }],
    },
    create(ctx) {
        const THREE = ctx.THREE;
        const scene = new THREE.Scene();
        const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2);
        camera.position.z = 1;
        const mat = new THREE.MeshBasicMaterial({ color: 0xc04020 });
        scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat));
        return {
            update() {
                if (!fx.busy)
                    return { same: true };
                const until = performance.now() + 30; // motion-kit:not-motion
                while (performance.now() < until) {
                    // A slow frame, on purpose.
                }
                return undefined;
            },
            render(target, s) {
                fx.seen.push(s.slow);
                ctx.renderer.setRenderTarget(target);
                ctx.renderer.render(scene, camera);
            },
            dispose() {
                mat.dispose();
            },
        };
    },
};
const stage = createStage({ headless: q.has("headless"), minScale: 1 });
let made = null;
const view = stage.view(document.getElementById("a"), {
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
        dur: 3,
        create: (c) => ({ render: ({ A, B, out }) => drawCopy(c.renderer, B ?? A, out) }),
    };
    void stage.handoff(view, { kind: "scene", scene: def.create(ctx) }, { kind: "scene", scene }, cut);
}
window.__fx = fx;
