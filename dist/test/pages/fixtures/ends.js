import { createStage } from "../../../src/index.js";
import { drawCopy } from "../../../src/stage/copy.js";
import { WARM_DT } from "../../../src/stage/warm.js";
const q = new URLSearchParams(location.search);
if (q.has("nofilm")) {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (id, o) {
        return id === "webgl2" ? null : get.call(this, id, o);
    };
}
const at = (id) => document.getElementById(id);
const el = at("a");
if (q.has("far"))
    el.style.top = "1300px";
const log = [];
const cue = (id, dur) => ({ id, role: "lead", start: 0, dur, ease: "linear", motion: "the colour moves", rel: "none", src: "test fixture: ends.html" });
const sheetOf = (scene) => {
    const n = Number(q.get("beats") ?? 0);
    if (n > 0)
        return { scene, beats: Array.from({ length: n }, (_, i) => ({ id: `b${i}`, drive: "time", cues: [cue(`${scene}.b${i}`, 100)] })) };
    return { scene, beats: [{ id: "only", drive: "time", cues: [cue(`${scene}.only`, 0.3)] }] };
};
/** The late pictures of the scene: while above 0, that many of its own materials show in play. */
let shown = 0;
function make(ctx, name, moments = 0) {
    const THREE = ctx.THREE;
    const world = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2);
    camera.position.z = 1;
    const mat = new THREE.MeshBasicMaterial();
    world.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat));
    // Each a program of its own.
    const late = Array.from({ length: moments }, (_, i) => {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.2), new THREE.ShaderMaterial({ fragmentShader: `void main() { gl_FragColor = vec4(${(i + 1).toFixed(1)} / 9.0, 0.0, 1.0, 1.0); }` }));
        m.position.set(-0.8 + 0.3 * i, 0, 0.5);
        m.visible = false;
        world.add(m);
        return m;
    });
    const draw = (target) => {
        ctx.renderer.setRenderTarget(target);
        ctx.renderer.render(world, camera);
    };
    let own = null;
    let steps = 0;
    let drawn = false;
    return {
        warm: late.map((m, i) => ({
            id: `m${i}`,
            draw(target) {
                log.push({ what: "moment", scene: name, n: i });
                if (q.has("dash") && scrollY === 0)
                    scrollTo({ top: 1000, behavior: "instant" });
                m.visible = true;
                draw(target);
                m.visible = false;
            },
        })),
        reset() {
            own = null;
            steps = 0;
            drawn = false;
            log.push({ what: "reset", scene: name, n: q.has("dice") ? ctx.random() : 0 });
        },
        update(s) {
            if (own === null || q.has("swarm"))
                own = ctx.random();
            steps++;
            log.push({ what: s.dt === WARM_DT ? "warm" : "update", scene: name, n: own });
            late.forEach((m, i) => (m.visible = i < shown));
            if (q.has("still")) {
                mat.color.setRGB(own, 0.5, 0.5);
                return drawn ? { same: true } : undefined;
            }
            mat.color.setRGB(own, s.t % 1, (steps % 16) / 16);
            return undefined;
        },
        render(target) {
            drawn = true;
            log.push({ what: "render", scene: name, n: 0 });
            draw(target);
        },
        pointer: (e) => (e.kind === "down" ? { capture: true, cursor: "grabbing" } : { cursor: "grab" }),
        dispose() {
            mat.dispose();
        },
    };
}
const born = (ctx, name) => void log.push({ what: "create", scene: name, n: ctx.random() });
/** What the page's `commit` does after the step it ran, once. */
let after = null;
const stage = createStage({
    headless: q.has("headless"),
    filmFallback: true,
    ...(q.has("held") && { holds: [{ when: [{ flag: "go", is: false }], hold: ["a"] }] }),
    commit(step) {
        step();
        const then = after;
        after = null;
        then?.();
    },
});
const cut = {
    id: "cut",
    dur: Number(q.get("handoff") || 1),
    create: (c) => ({ render: ({ A, B, p, out }) => drawCopy(c.renderer, p < 1 ? (A ?? B) : (B ?? A), out) }),
};
let ctxA = null;
let sceneA = null;
function view(id = "a", place = el) {
    return stage.view(place, {
        id,
        cost: "light",
        finish: "bypass",
        sheet: sheetOf(id),
        create(ctx) {
            born(ctx, id);
            const moments = Number(q.get("moments") ?? 0);
            if (id === "a")
                ctxA = ctx;
            if (!q.has("async"))
                return (sceneA = make(ctx, id, moments));
            return new Promise((r) => setTimeout(r, 300)).then(() => {
                born(ctx, id);
                return (sceneA = make(ctx, id, moments));
            });
        },
    }, q.has("arriving") ? { arriving: { def: cut, from: { kind: "page", el: place } } } : {});
}
const a = view();
if (q.has("handoff") && ctxA && sceneA)
    void stage.handoff(a, { kind: "scene", scene: make(ctxA, "from") }, { kind: "scene", scene: sceneA }, cut);
const steps = { n: 0, late: false };
if (q.has("player")) {
    const p = stage.player({ scene: "p", beats: [{ id: "run", drive: "time", cues: [cue("p.run", Number(q.get("player")))] }] }, {
        step() {
            steps.n++;
            if (!q.has("late") || steps.late || !p.clock.still)
                return;
            steps.late = true;
            after = () => (el.style.opacity = "0.5");
        },
        rest: () => true,
    });
    stage.bind(at("cap"), "p", "p.run", (cap, v) => (cap.style.opacity = String(v)));
}
if (q.has("held"))
    stage.bind(at("cap"), "a", "a.only", (cap, v) => (cap.style.opacity = String(v)));
/** Work the page registers and lets go by hand. */
let free = null;
/** A film of one second made in the page, and the sidecar that belongs to it. `warm`: the moments to draw behind the video, one a frame. */
async function filmOf(warm = []) {
    const c = document.createElement("canvas");
    c.width = 64;
    c.height = 40;
    const g = c.getContext("2d");
    const rec = new MediaRecorder(c.captureStream(30), { mimeType: "video/webm;codecs=vp8" });
    const parts = [];
    rec.ondataavailable = (e) => parts.push(e.data);
    const done = new Promise((r) => (rec.onstop = () => r()));
    rec.start();
    for (let i = 0; i < 30; i++) {
        g.fillStyle = i % 2 ? "#c04020" : "#2040c0";
        g.fillRect(0, 0, 64, 40);
        await new Promise((r) => setTimeout(r, 33)); // motion-kit:not-motion
    }
    rec.stop();
    await done;
    const side = { take: 60, fps: 30, size: { w: 64, h: 40 }, look: "take", commit: "", code: "own", warm };
    return {
        sources: [{ src: URL.createObjectURL(new Blob(parts, { type: "video/webm" })), type: "video/webm" }],
        sidecar: URL.createObjectURL(new Blob([JSON.stringify(side)], { type: "application/json" })),
        code: "own",
    };
}
window.__fx = {
    stage,
    a,
    el,
    log,
    steps,
    view,
    filmOf,
    show: (n) => void (shown = n),
    /** A hand-off in view "a" that starts in the middle of its play, into a new scene "x". */
    intoX() {
        if (!ctxA || !sceneA)
            return;
        const x = make(ctxA, "x", Number(q.get("moments") ?? 0));
        void stage.handoff(a, { kind: "scene", scene: sceneA }, { kind: "scene", scene: x }, cut);
        sceneA = x;
    },
    /** A second view "b" whose picture is a hand-off out of the scene view "a" shows. */
    outOfA() {
        let ctx = null;
        const b = stage.view(at("b"), { id: "b", cost: "light", finish: "bypass", sheet: sheetOf("b"), create: (c) => ((ctx = c), make(c, "b")) });
        if (ctx && sceneA)
            void stage.handoff(b, { kind: "scene", scene: sceneA }, { kind: "scene", scene: make(ctx, "to") }, { ...cut, id: "out" });
    },
    wait: () => stage.pending(new Promise((r) => (free = r)), "the test's work"),
    free: () => free?.(),
};
