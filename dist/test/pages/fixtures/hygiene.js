import { createStage } from "../../../src/index.js";
const q = new URLSearchParams(location.search);
const fault = q.get("fault") ?? "none";
const errors = [];
const origError = console.error.bind(console);
console.error = (...a) => {
    errors.push(a.map(String).join(" "));
    origError(...a);
};
const warns = [];
const origWarn = console.warn.bind(console);
console.warn = (...a) => {
    warns.push(a.map(String).join(" "));
    origWarn(...a);
};
const stage = createStage({ headless: q.has("headless") });
const renderer = stage.renderer;
/** What the renderer looked like before any scene ran. */
const orig = {
    shadowType: renderer.shadowMap.type,
    shadowAuto: renderer.shadowMap.autoUpdate,
    shadowNeeds: renderer.shadowMap.needsUpdate,
    render: renderer.render,
    tone: renderer.toneMapping,
    width: renderer.domElement.width,
};
/** What scene y saw at the start of each of its updates. */
const seen = [];
/** What scene x's `isMainPass` said during its renders: its own target, a side target, null, y's target. */
const main = [];
/** The last target scene y rendered into, so scene x can ask `isMainPass` about another view's target. */
const handedTo = {};
/** What scene x read from shadowMap.needsUpdate at the start of its renders. */
const needsInRender = [];
const log = { disposed: [] };
function make(id, hex) {
    const base = {
        id,
        cost: "light",
        sheet: { scene: id, beats: [{ id: "only", drive: "time", cues: [] }] },
        create(ctx) {
            const THREE = ctx.THREE;
            const scene = new THREE.Scene();
            const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2);
            camera.position.z = 1;
            const plane = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(hex) }));
            scene.add(plane);
            const side = id === "x" ? ctx.target(8, 8) : null;
            // Runs after create returns, outside every span.
            if (id === "x" && fault === "outside")
                void Promise.resolve().then(() => (ctx.renderer.toneMapping = THREE.ACESFilmicToneMapping));
            return {
                resize() {
                    if (id === "x" && fault === "resizeSetSize")
                        ctx.renderer.setSize(10, 10, false);
                },
                update() {
                    if (id === "x" && fault === "loseContext")
                        ctx.renderer.getContext().getExtension("WEBGL_lose_context")?.loseContext();
                    const r = ctx.renderer;
                    if (id === "y") {
                        seen.push({ type: r.shadowMap.type, auto: r.shadowMap.autoUpdate, needs: r.shadowMap.needsUpdate, renderIsOriginal: r.render === orig.render });
                        return;
                    }
                    if (fault === "shadowType")
                        r.shadowMap.type = THREE.PCFSoftShadowMap;
                    if (fault === "autoUpdate")
                        r.shadowMap.autoUpdate = false;
                    if (fault === "needsUpdate" || fault === "needsUpdateUsed")
                        r.shadowMap.needsUpdate = true;
                    if (fault === "wrapRender") {
                        const inner = r.render;
                        r.render = function (s, c) {
                            inner.call(this, s, c);
                        };
                    }
                    if (fault === "setSize")
                        r.setSize(10, 10);
                },
                render(target) {
                    const r = ctx.renderer;
                    if (id === "y")
                        handedTo["y"] = target;
                    if (id === "x" && main.length < 4) {
                        main.push({
                            own: ctx.isMainPass(target),
                            side: side ? ctx.isMainPass(side) : false,
                            none: ctx.isMainPass(null),
                            other: handedTo["y"] ? ctx.isMainPass(handedTo["y"]) : false,
                        });
                    }
                    if (id === "x" && fault === "needsUpdateUsed")
                        needsInRender.push(r.shadowMap.needsUpdate);
                    r.setRenderTarget(target);
                    r.render(scene, camera);
                    // Three clears the flag itself while it renders shadows; do the same here.
                    if (id === "x" && fault === "needsUpdateUsed")
                        r.shadowMap.needsUpdate = false;
                    if (id === "x" && fault === "clearAlpha")
                        r.setClearColor(0x000000, 1);
                    if (id === "x" && fault === "sideTarget" && side)
                        r.setRenderTarget(side);
                },
                dispose() {
                    log.disposed.push(id);
                    if (id === "x" && fault === "forceContextLoss")
                        ctx.renderer.forceContextLoss();
                    if (id === "x" && fault === "swallow") {
                        try {
                            ctx.renderer.dispose();
                        }
                        catch {
                            // The scene hides the throw. The stage must still record the attempt.
                        }
                    }
                    plane.geometry.dispose();
                    plane.material.dispose();
                },
            };
        },
    };
    return {
        ...base,
        create(ctx) {
            const inst = base.create(ctx);
            if (id !== "x" || (fault !== "awaitTone" && fault !== "awaitForce"))
                return inst;
            // Work after the first await runs outside the span that called create.
            return (async () => {
                await Promise.resolve();
                if (fault === "awaitTone")
                    ctx.renderer.toneMapping = ctx.THREE.ACESFilmicToneMapping;
                else
                    ctx.renderer.forceContextLoss();
                return inst;
            })();
        },
    };
}
const handles = {
    x: stage.view(document.getElementById("x"), make("x", "#c04020")),
    y: stage.view(document.getElementById("y"), make("y", "#2080c0")),
};
window["__fx"] = { stage, handles, orig, seen, main, needsInRender, log, errors, warns, fault };
