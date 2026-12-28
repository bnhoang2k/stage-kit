import "./no-float.js";
import "./gpu-max.js";
import { readPx, toBuffer as bufferBox } from "./pixels.js";
import { createStage } from "../../../src/index.js";
const q = new URLSearchParams(location.search);
// Record console.error so a test can count the errors a failed scene logs.
const errors = [];
const origError = console.error.bind(console);
console.error = (...a) => {
    errors.push(a.map(String).join(" "));
    origError(...a);
};
const log = { created: [], disposed: [], sideDisposed: [], autoClear: [], context: [], renders: {}, ratio: {} };
const [maxRatioId, maxRatioValue] = (q.get("maxratio") ?? "").split(":");
/** A solid-colour plane. Its top-left corner is a small quad whose light value is 4.0. */
function solid(id, hex) {
    return {
        id,
        cost: "light",
        // No film look: these tests read the composite and the sRGB encode, so the fixture colours come out as written. The plain finish
        // applies no grade; its dither (1/255) still runs, and the tests' tolerances cover it.
        finish: "plain",
        ...(maxRatioId === id && { maxRatio: Number(maxRatioValue) }),
        ...(q.get("resample") === id && { resample: true }),
        sheet: { scene: id, beats: [{ id: "only", drive: "time", cues: [] }] },
        create(ctx) {
            if (q.get("fail") === id)
                throw new Error("planted failure in " + id);
            const THREE = ctx.THREE;
            log.created.push(id);
            const scene = new THREE.Scene();
            const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2);
            camera.position.z = 1;
            const plane = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(hex) }));
            scene.add(plane);
            const lamp = new THREE.MeshBasicMaterial();
            lamp.color.setRGB(4, 4, 4);
            const corner = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.2), lamp);
            corner.position.set(-0.9, 0.9, 0.5);
            scene.add(corner);
            // A side target made in create: the stage must keep owning it through a zero-size box.
            const side = ctx.target(8, 8);
            side.addEventListener("dispose", () => log.sideDisposed.push(id));
            const script = id === "a" ? (q.get("script")?.split(",") ?? []) : [];
            let calls = 0;
            return {
                reset() {
                    calls = 0;
                },
                update(s) {
                    // Renderer state a scene sees at the start of each update (frames 1 to 6 of view a).
                    if (id === "a" && log.autoClear.length < 6)
                        log.autoClear.push(ctx.renderer.autoClear);
                    const word = script[calls++];
                    if (word === "s" || (q.has("rests") && (s.p.at(-1) ?? 0) >= 1))
                        return { same: true };
                    return word === "r" ? { rest: true } : undefined;
                },
                render(target) {
                    log.renders[id] = (log.renders[id] ?? 0) + 1;
                    log.ratio[id] = ctx.pixelRatio();
                    ctx.renderer.setRenderTarget(target);
                    ctx.renderer.render(scene, camera);
                },
                dispose() {
                    log.disposed.push(id);
                    plane.geometry.dispose();
                    plane.material.dispose();
                    corner.geometry.dispose();
                    lamp.dispose();
                },
            };
        },
    };
}
const COLORS = { a: "#c04020", b: "#2080c0", c: "#40c040" };
// ?hold adds a declared hold: while flag "freeze" is true, view a is held.
const stage = createStage({
    headless: q.has("headless"),
    // ?margin=<px>: the canvas draws this far above and below the window. A test value only; the default is the stage's.
    ...(q.has("margin") && { margin: Number(q.get("margin")) }),
    ...(q.has("hold") && { holds: [{ when: [{ flag: "freeze", is: true }], hold: ["a"] }] }),
});
const handles = {};
function make(el, id, hex) {
    const h = stage.view(el, solid(id, hex));
    handles[id] = h;
    return h;
}
// ?clip adds the third view, whose placeholder sits inside a zero-height clip. ?order=<ids> registers the views in the order the test names
// (a comma list), not the page's, so a test can register them against the document order of their placeholders.
const ids = q.has("clip") ? ["a", "b", "c"] : ["a", "b"];
const order = q.get("order")?.split(",").filter((id) => ids.includes(id)) ?? ids;
for (const id of order) {
    const el = document.getElementById(id);
    if (el)
        make(el, id, COLORS[id] ?? "#ffffff");
}
const canvas = stage.renderer.domElement;
function toBuffer() {
    return bufferBox(canvas);
}
/** The drawing buffer at a window CSS point as [r, g, b, a], premultiplied, 0 to 255. */
function px(x, y) {
    return readPx(stage.renderer.getContext(), canvas, x, y);
}
/** The first and last CSS coordinate along a row (axis "x") or a column (axis "y") where alpha is at least 128. */
function extent(axis, fixed, from, to) {
    // One readPixels for the whole strip: a read per pixel stalls the GPU and slows every frame.
    const gl = stage.renderer.getContext();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const m = toBuffer();
    const sx = m.sx;
    const sy = m.sy;
    // Window coordinates into the canvas's CSS coordinates, and back at the end.
    const shift = axis === "x" ? m.left : m.top;
    const at = fixed - (axis === "x" ? m.top : m.left);
    const lo = Math.max(0, Math.floor(from - shift));
    const hi = Math.ceil(to - shift);
    let strip;
    if (axis === "x") {
        const by = Math.min(canvas.height - 1, Math.max(0, canvas.height - 1 - Math.floor(at * sy)));
        const x0 = Math.floor(lo * sx);
        const n = Math.min(canvas.width, Math.ceil(hi * sx)) - x0;
        strip = new Uint8Array(Math.max(0, n) * 4);
        gl.readPixels(x0, by, Math.max(0, n), 1, gl.RGBA, gl.UNSIGNED_BYTE, strip);
    }
    else {
        const bx = Math.min(canvas.width - 1, Math.max(0, Math.floor(at * sx)));
        const y0 = Math.max(0, canvas.height - Math.min(canvas.height, Math.ceil(hi * sy)));
        const n = canvas.height - Math.floor(lo * sy) - y0;
        strip = new Uint8Array(Math.max(0, n) * 4);
        gl.readPixels(bx, y0, 1, Math.max(0, n), gl.RGBA, gl.UNSIGNED_BYTE, strip);
        // Rows come bottom-up; flip so index 0 is the top.
        const flipped = new Uint8Array(strip.length);
        const rows = strip.length / 4;
        for (let i = 0; i < rows; i++)
            flipped.set(strip.subarray(i * 4, i * 4 + 4), (rows - 1 - i) * 4);
        strip = flipped;
    }
    const pixels = strip.length / 4;
    let first = -1;
    let last = -1;
    for (let i = 0; i < pixels; i++) {
        if ((strip[i * 4 + 3] ?? 0) >= 128) {
            if (first < 0)
                first = i;
            last = i;
        }
    }
    if (first < 0)
        return null;
    // Convert pixel index back to CSS coordinates (the fixture runs at a device ratio of 1).
    return [shift + lo + first / (axis === "x" ? sx : sy), shift + lo + (last + 1) / (axis === "x" ? sx : sy)];
}
stage.onContext((lost) => log.context.push(lost));
window["__fx"] = { stage, make, handles, log, errors, px, extent, canvas };
