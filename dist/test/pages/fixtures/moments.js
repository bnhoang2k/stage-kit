import { createStage } from "../../../src/index.js";
const q = new URLSearchParams(location.search);
const el = document.getElementById("view");
if (q.has("far"))
    el.style.top = "1300px";
const CUE = { id: "only", role: "lead", start: 0, dur: 0.2, ease: "linear", motion: "nothing moves on screen", rel: "none", src: "test fixture: moments.html" };
const sheet = { scene: "a", beats: [{ id: "only", drive: "time", cues: [CUE] }] };
const stage = createStage();
const fx = {
    log: [],
    resets: 0,
    late: false,
    show() {
        fx.late = true;
    },
};
const frame = () => window.__stage.frames();
function scene(ctx, lists) {
    const THREE = ctx.THREE;
    const world = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2);
    camera.position.z = 1;
    const first = new THREE.Mesh(new THREE.PlaneGeometry(1, 2), new THREE.MeshBasicMaterial({ color: 0xc04020 }));
    const second = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshNormalMaterial());
    second.position.x = 0.5;
    second.visible = false;
    world.add(first, second);
    const draw = (target) => {
        ctx.renderer.setRenderTarget(target);
        ctx.renderer.render(world, camera);
    };
    return {
        ...(lists && {
            warm: [
                {
                    id: "second",
                    draw(target) {
                        fx.log.push({ what: "moment", frame: frame() });
                        second.visible = true;
                        draw(target);
                    },
                },
            ],
        }),
        reset() {
            fx.resets++;
        },
        update() {
            second.visible = fx.late;
        },
        render(target) {
            fx.log.push({ what: "live", frame: frame() });
            draw(target);
        },
        dispose() { },
    };
}
let ctx = null;
const view = stage.view(el, { id: "a", cost: "light", finish: "plain", sheet, create: (c) => ((ctx = c), scene(c, !q.has("none") && !q.has("handoff"))) });
if (q.has("handoff") && ctx !== null) {
    const through = {
        id: "through",
        dur: 0.2,
        create(c) {
            const THREE = c.THREE;
            const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ depthTest: false }));
            const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
            return {
                render({ A, B, p, out }) {
                    quad.material.map = p < 1 && A ? A : B;
                    quad.material.needsUpdate = quad.material.version === 0;
                    c.renderer.setRenderTarget(out);
                    c.renderer.render(quad, cam);
                },
            };
        },
    };
    void stage.handoff(view, { kind: "scene", scene: scene(ctx, false) }, { kind: "scene", scene: scene(ctx, true) }, through);
}
window.__fx = fx;
