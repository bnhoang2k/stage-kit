import { createLens, createStage, crossfade } from "../../../src/index.js";
const q = new URLSearchParams(location.search);
const plant = q.get("plant") ?? "";
const drive = (q.get("drive") ?? "time");
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const beat = (id, cue, motion, drive, after) => ({ id, drive, ...(after !== undefined && { after }), cues: [{ id: cue, role: "lead", start: 0, dur: 0.6, ease: "linear", motion, rel: "none", src: "test fixture" }] });
/** ?beats: a second beat follows, after the hold a sheet gets by itself, and one hangs beside the line, where only a pick goes. */
const sheet = (scene) => ({ scene, beats: [beat("only", "slide", "slides across", drive), ...(q.has("beats") ? [beat("late", "stay", "stays", "time"), beat("side", "wait", "waits", "time", "only")] : [])] });
/** An error in a listener of the page's own, a task after its scripts have run. */
const later = (then) => {
    const c = new MessageChannel();
    c.port1.onmessage = then;
    c.port2.postMessage(0);
};
const image = (src) => void (document.body.appendChild(new Image()).src = src);
const throws = (what) => {
    throw new Error(`planted: ${what}`);
};
/** Each hides a part of the page. */
const PLANTS = {
    "create-throws": { create: () => throws("no model") },
    "update-throws": { update: (s) => void (s.p[0] >= 0.5 && throws("no such bone")) },
    "render-throws": { render: () => throws("no such pass") },
    "reduced-throws": { create: () => void (reduced && throws("no still picture")) },
    "page-throws": { page: () => later(() => throws("a late error")) },
    "page-rejects": { page: () => void Promise.reject(new Error("planted: a load that failed")) },
    "reduced-page-throws": { page: () => void (reduced && later(() => throws("a late error"))) },
    "binding-throws": { page: () => stage.bind(document.getElementById("cap"), "b", "slide", () => throws("no caption")) },
    "image-missing": { page: () => image("no-such-picture.png") },
    "script-missing": { page: () => void (document.head.appendChild(document.createElement("script")).src = "no-such-script.js") },
    "texture-missing": { create: (ctx) => void new ctx.THREE.TextureLoader().load("no-such-texture.png") },
    // What GLTFLoader does with a model that is not there and no onError: it logs, and nothing throws.
    "model-missing": { page: () => void fetch("no-such-model.glb").then((r) => r.ok || console.error(new Error("no model"))) },
    "shader-broken": {
        create: (ctx) => {
            const THREE = ctx.THREE;
            extra = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ fragmentShader: "void main() { gl_FragColor = nothing; }" }));
        },
    },
    "nan-pixels": { update: (_s, { mat }) => void mat.color.setRGB(NaN, 0.2, 0.2) },
    "endless-pixels": { update: (_s, { mat }) => void mat.color.setRGB(1e9, 0.2, 0.2) },
    // A fault that is over before the beat has ended, and one that starts there.
    "nan-midway": { update: (s, { mat }) => void mat.color.setRGB(s.p[0] > 0 && s.p[0] < 1 ? NaN : 0.2, 0.2, 0.2) },
    "nan-at-the-end": { update: (s, { mat }) => void mat.color.setRGB(s.p[0] >= 1 ? NaN : 0.2, 0.2, 0.2) },
    "nan-grade": { update: (s) => s.grade({ exposure: NaN }) },
    "nan-light-grade": { update: (s) => s.grade({ light: { saturation: Number(undefined) } }) },
    empty: { update: (_s, { group }) => void (group.visible = false) },
    // The mesh stands nowhere, so nothing of it is drawn, and nothing in the picture is a wrong number.
    "nan-place": { update: (_s, { group }) => void group.position.setX(NaN) },
    held: { page: () => stage.setFlag("closed", true) },
};
/** Honest pages that look like one of those. */
const ALIKE = {
    "fades-out": { update: (s, { mat }) => void (mat.opacity = 1 - s.p[0]) },
    "fades-in": { update: (s, { mat }) => void (mat.opacity = s.p[0]) },
    // Empty at its start and at its end, and there in between.
    "flies-through": { update: (s, { group }) => void (group.visible = s.p[0] > 0.6 && s.p[0] < 0.95) },
    "host-script": { page: () => void (document.head.appendChild(document.createElement("script")).src = "/_vercel/insights/script.js") },
    "sends-beacon": { page: () => void navigator.sendBeacon("/seen", "1") },
    "bright-light": { update: (_s, { mat }) => void mat.color.setRGB(60_000, 0.2, 0.2) },
    "rejects-abort": { page: () => void Promise.reject(new DOMException("stopped on purpose", "AbortError")) },
    "cancelled-animation": {
        page: () => {
            const a = document.getElementById("cap").animate([{ opacity: 0.5 }, { opacity: 1 }], 1000);
            void a.finished;
            a.cancel();
        },
    },
    "observer-loop": {
        page: () => {
            const cap = document.getElementById("cap");
            let n = 0;
            new ResizeObserver(() => void (n++ < 5 && (cap.style.height = `${20 + n}px`))).observe(cap);
        },
    },
    "says-warning": { page: () => console.warn("a word of advice") },
    "says-error": { page: () => console.error("the page's own word") },
    "fetch-handled": { page: () => void fetch("no-such-sidecar.json").then((r) => r.ok) },
    "caught-error": {
        page: () => {
            try {
                throws("caught");
            }
            catch {
                // The page has an answer to it.
            }
        },
    },
};
const quirk = PLANTS[plant] ?? ALIKE[plant] ?? {};
let extra = null;
let ctxA = null;
function scene(id, hex, quirks) {
    return {
        id,
        cost: "light",
        sheet: sheet(id),
        create(ctx) {
            if (id === "a")
                ctxA = ctx;
            extra = null;
            quirks.create?.(ctx);
            const THREE = ctx.THREE;
            const world = new THREE.Scene();
            const lensed = q.has("lens") && id === "b";
            const camera = lensed ? new THREE.PerspectiveCamera(40, 4 / 3, 0.1, 40) : new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2);
            if (!lensed)
                camera.position.z = 1;
            const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(hex), transparent: true });
            const group = new THREE.Group();
            group.add(new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat));
            if (extra)
                group.add(extra);
            if (lensed)
                group.position.z = -4;
            world.add(group);
            const lens = lensed ? createLens(ctx) : null;
            let t = 0;
            let drawn = "";
            const look = () => [...mat.color.toArray(), mat.opacity, group.visible, group.position.x].join();
            let last = null;
            return {
                camera,
                update(s) {
                    last = s;
                    t = s.t;
                    group.position.x = 0.4 * s.k("slide");
                    quirks.update?.(s, { mat, group });
                    return ((s.p[0] ?? 0) >= 1 || drive === "input" || drive === "scroll") && look() === drawn ? { same: true } : undefined;
                },
                render(target) {
                    if (last)
                        quirks.render?.(last);
                    const r = ctx.renderer;
                    if (lens) {
                        r.setRenderTarget(lens.layer("main", target.width, target.height));
                        r.clear(true, true, true);
                        r.render(world, camera);
                        r.setRenderTarget(target);
                        lens.draw(target, { t, camera: camera, subject: group, aperture: 0.01, halation: 0, edges: 0 });
                    }
                    else {
                        r.setRenderTarget(target);
                        r.render(world, camera);
                    }
                    drawn = look();
                },
                dispose() { },
            };
        },
    };
}
const stage = createStage({ headless: q.has("headless"), holds: [{ when: [{ flag: "closed", is: true }], hold: ["a", "b"] }] });
const a = stage.view(document.getElementById("a"), scene("a", "#c04020", {}));
const b = stage.view(document.getElementById("b"), scene("b", "#2080c0", quirk));
if (drive === "scroll") {
    // Each beat ends at a scroll of its own. The walk looks every half window, so b is seen at its start, at its half and at its end. Under reduced motion both stand at their end.
    const at = () => {
        a.clock.scroll(reduced ? 1 : Math.min(1, scrollY / 90));
        b.clock.scroll(reduced ? 1 : Math.min(1, Math.max(0, scrollY - 160) / 400));
    };
    at();
    addEventListener("scroll", at, { passive: true });
}
if (q.has("handoff") && ctxA) {
    // ?handoff=<what>: throws (it breaks past its half), nan (its picture is no number there), nan-ends (at both ends), same (it draws one picture all along).
    const what = q.get("handoff");
    const side = (hex) => ({ kind: "scene", scene: scene(hex, hex, {}).create(ctxA) });
    const def = {
        ...crossfade,
        dur: 0.8,
        create(ctx) {
            const inner = crossfade.create(ctx);
            const THREE = ctx.THREE;
            const quad = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(NaN, 0, 0) }));
            const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, -1, 1);
            return {
                ...inner,
                render(io) {
                    if (what === "throws" && io.p > 0.5)
                        throws("the hand-off breaks");
                    inner.render(what === "same" ? { ...io, p: 0 } : io);
                    if ((what === "nan" && io.p > 0.5) || (what === "nan-ends" && (io.p <= 0 || io.p >= 1))) {
                        const auto = ctx.renderer.autoClear;
                        ctx.renderer.autoClear = false;
                        ctx.renderer.setRenderTarget(io.out);
                        ctx.renderer.render(quad, cam);
                        ctx.renderer.autoClear = auto;
                    }
                },
            };
        },
    };
    stage.handoff(a, side("#c04020"), side("#40c060"), def);
}
quirk.page?.();
// ?deaf: once the page has been drawn it never answers again.
if (q.has("deaf"))
    stage.bind(document.getElementById("cap"), "b", "slide", () => { for (;;)
        ; });
