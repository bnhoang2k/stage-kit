import "../no-float.js";
import { createStage, crossfade } from "../../../../src/index.js";
const q = new URLSearchParams(location.search);
function make(ctx, hex, unique) {
    const THREE = ctx.THREE;
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(40, 1.5, 0.1, 20);
    camera.position.z = 3;
    const mat = unique
        ? new THREE.MeshPhysicalMaterial({ color: hex, clearcoat: 1, sheen: 1, iridescence: 1 })
        : new THREE.MeshBasicMaterial({ color: hex });
    scene.add(new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12), mat));
    if (unique)
        scene.add(new THREE.AmbientLight(0xffffff, 1), new THREE.DirectionalLight(0xffffff, 2));
    return {
        camera,
        update() { },
        render(target) {
            ctx.renderer.setRenderTarget(target);
            ctx.renderer.render(scene, camera);
        },
        dispose() { },
    };
}
const sheet = { scene: "b", beats: [{ id: "only", drive: "time", cues: [] }] };
let ctx0 = null;
let hostB = null;
const a = { id: "a", cost: "light", sheet: { ...sheet, scene: "a" }, create: (ctx) => make(ctx, 0x3060c0, false) };
const b = {
    id: "b",
    cost: "light",
    sheet,
    create(ctx) {
        ctx0 = ctx;
        hostB = make(ctx, 0xc06030, true);
        return hostB;
    },
};
const stage = createStage({ headless: q.has("headless") });
// ?slow: the page loads for 3 s before it makes a view, as one with models does, and says so to the stage.
if (q.has("slow")) {
    const loading = new Promise((done) => setTimeout(done, 3000)); // motion-kit:not-motion
    stage.pending(loading, "the models");
    await loading;
}
const elA = document.getElementById("a");
const elB = document.getElementById("b");
stage.view(elA, a);
const vb = stage.view(elB, b, q.has("noarriving") ? {} : { arriving: { def: crossfade, from: { kind: "page", el: elB } } });
if (!ctx0 || !hostB)
    throw new Error("handoff-at-load: view b was not built synchronously");
stage.handoff(vb, { kind: "scene", scene: make(ctx0, 0x3060c0, false) }, { kind: "scene", scene: hostB }, { ...crossfade, dur: 30 });
