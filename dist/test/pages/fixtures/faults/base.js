import "../no-float.js";
import { createScheduler, createStage, crossfade } from "../../../../src/index.js";
/** Pages that plant a fault are also run with `?ok`: the same page with nothing planted, which must pass. */
const q = new URLSearchParams(location.search);
const planted = !q.has("ok");
/** One cue with every field the sheet wants; `src` is left out for the `cue-source` fault. */
const CUE = { id: "slide", role: "lead", start: 0, dur: 1, ease: "linear", motion: "slides in", rel: "none" };
function sheet(id, withSrc, two = false) {
    const cue = withSrc ? { ...CUE, src: "test fixture: the gate's fault page" } : CUE;
    // `?cut` (scrub-symmetry): two step beats of length 0, as a rail of picks has. The step into beat 1 is a cut; so is the back.
    if (two && q.has("cut"))
        return { scene: id, beats: [{ id: "first", drive: "step", dur: 0, cues: [{ ...cue, dur: 0 }] }, { id: "second", drive: "step", dur: 0, cues: [{ ...cue, id: "second", dur: 0 }] }] };
    // Two beats for the scrub: beat 0 holds for 1 s, beat 1 runs 1 s with its own cue.
    if (two)
        return { scene: id, beats: [{ id: "first", drive: "time", hold: 1, cues: [cue] }, { id: "second", drive: "time", cues: [{ ...cue, id: "second" }] }] };
    return { scene: id, beats: [{ id: "only", drive: "time", cues: [cue] }] };
}
/** The context of the first scene made, for a page that builds hand-off sides by hand. */
let ctx0 = null;
/** A solid-colour plane. `fault` says which rule the scene breaks, when it is this scene's turn. */
function solid(id, hex, fault, breaks) {
    return {
        id,
        // The scheduler faults need a heavy scene: `a` (and `b` too, for the maxHeavy fault).
        cost: (fault === "scheduler" && id === "a") || fault === "scheduler-max-heavy" ? "heavy" : "light",
        sheet: sheet(id, !(breaks && fault === "cue-source"), fault === "scrub-symmetry" || fault === "hdr-headroom" || (fault === "reduced-collapse" && (q.has("two") || q.has("hold") || q.has("never")))),
        // The second light is lit only in the second beat, so a read in the first beat would not find it.
        ...(fault === "hdr-headroom" && breaks && { lights: [{ x: 0.5, y: 0.5 }, { x: 0.2, y: 0.2, beats: ["second"] }, ...(q.has("ghost") ? [{ x: 0.8, y: 0.8, beats: ["nope"] }] : [])] }),
        create(ctx) {
            ctx0 ??= ctx;
            const THREE = ctx.THREE;
            const scene = new THREE.Scene();
            const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2);
            camera.position.z = 1;
            // seek-twice: a colour from Math.random, so two fresh pages draw two pictures.
            const color = breaks && fault === "seek-twice" ? new THREE.Color(Math.random(), Math.random(), Math.random()) : new THREE.Color(hex);
            const base = new THREE.MeshBasicMaterial({ color });
            scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), base));
            const tint = new THREE.Color(0xe0e060);
            let own = 0;
            let glide = 0;
            let live = null;
            let later = null;
            let spun = false;
            const physical = () => {
                const m = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.2), new THREE.MeshPhysicalMaterial({ color: 0x40c0a0, clearcoat: 1, sheen: 1, iridescence: 1 }));
                m.position.z = 0.5;
                scene.add(m);
                return m;
            };
            if (breaks && fault === "hdr-headroom") {
                // A lamp at the declared light. The planted fault clamps its output to 1.0.
                const lamp = new THREE.MeshBasicMaterial();
                lamp.color.setRGB(planted ? 1 : 4, planted ? 1 : 4, planted ? 1 : 4);
                const quad = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.3), lamp);
                quad.position.z = 0.5;
                scene.add(quad);
                later = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.2), lamp);
                later.position.set(-0.6, 0.6, 0.5);
                later.visible = false;
                scene.add(later);
            }
            // The ok page builds its physical material up front, so warm-up compiles it. The planted one builds it on its first live frame.
            if (breaks && fault === "first-frame-spike" && (!planted || q.has("slow")))
                live = physical();
            if (breaks && fault === "own-loop") {
                // A scene with its own loop: the stage owns the frame.
                const loop = () => void requestAnimationFrame(loop); // motion-kit:not-motion
                requestAnimationFrame(loop); // motion-kit:not-motion
            }
            return {
                update(s) {
                    let answer;
                    if (later)
                        later.visible = s.beat >= 1;
                    if (breaks && fault === "first-frame-spike" && planted && !q.has("slow") && !live && s.dt >= 1e-3)
                        live = physical();
                    if (breaks && fault === "first-frame-spike" && q.has("slow") && !spun && s.dt >= 1e-3) {
                        // A heavy synchronous loop on the first live update: no timer, no clock read, no frame request. Its size is SPIN (see the report for how it was sized).
                        spun = true;
                        let x = 0;
                        for (let i = 0; i < SPIN; i++)
                            x += Math.sqrt(i);
                        spent = x;
                    }
                    if (breaks && fault === "reduced-collapse" && planted && s.reduced && (!q.has("hold") || s.beat === 0))
                        base.color.setHSL((s.t * 0.5) % 1, 0.8, 0.5);
                    if (fault === "scrub-symmetry") {
                        // The clean scene is a function of its cue. The planted one keeps a tween of its own that only runs forward.
                        let mix = s.k("second");
                        if (q.has("cut")) {
                            // A cut sheet: the scene glides to its beat on its own, on the frame's dt (a spring's job), at rest within
                            // about 1 s (?spring: about 2 s). The planted one latches the tint once it has been in beat 1, so a cut back does not restore it.
                            // The scene says when it has rested: `same` once the glide is done. Variants of view b's answer: ?never (never says it rests),
                            // ?forever (says `rest` on every frame, with a fast glide), ?sway (says `rest` once the glide is done and sways on the scene clock), ?lie (says `rest` from the first frame, while the glide still settles).
                            if (s.beat === 1)
                                own = 1;
                            const want = breaks && planted ? own : s.beat === 1 ? 1 : 0;
                            glide += (want - glide) * Math.min(1, s.dt * (q.has("spring") ? 4.6 : q.has("forever") ? 48 : 8));
                            if (Math.abs(want - glide) < 1e-4)
                                glide = want;
                            // ?forever: a fast glide (a fifth of the way left each frame, so a few frames after the cut back it has rested) and `rest` on every
                            // frame, across the cut too, as a scene whose idle sway never stops says it. Its restSince is from before the cut.
                            mix = glide;
                            const settled = glide === want;
                            if (breaks && q.has("forever"))
                                answer = { rest: true };
                            else if (breaks && q.has("never"))
                                answer = undefined;
                            else if (breaks && q.has("lie"))
                                answer = { rest: true };
                            else if (settled)
                                answer = breaks && q.has("sway") ? { rest: true } : { same: true };
                            if (breaks && q.has("sway"))
                                mix += 0.02 * Math.sin(s.t * 3);
                        }
                        else if (breaks && planted) {
                            if (!s.reduced && (s.p[1] ?? 0) > 0)
                                own += s.dt;
                            mix = own;
                        }
                        base.color.copy(color).lerp(tint, Math.min(1, mix));
                    }
                    if (breaks && fault === "stock-drift")
                        s.grade({ grain: 0.12 });
                    if (breaks && fault === "renderer-hygiene") {
                        // Wraps renderer.render and does not put it back.
                        const real = ctx.renderer.render;
                        ctx.renderer.render = function (...a) {
                            real.apply(this, a);
                        };
                    }
                    return answer;
                },
                render(target) {
                    if (breaks && fault === "no-screen-writes") {
                        // Draws to the canvas itself, then binds the view's target again, so no renderer setting is left changed.
                        ctx.renderer.setRenderTarget(null);
                        ctx.renderer.render(scene, camera);
                    }
                    ctx.renderer.setRenderTarget(target);
                    ctx.renderer.render(scene, camera);
                },
                dispose() { },
            };
        },
    };
}
/**
 * Iterations of the fault page's synchronous loop (`?slow`). Sized by measuring the frame gap it causes: 266.6, 283.3 and 266.7 ms in three gate
 * runs (`--checks first-frame-spike`), against a steady frame the stage drew after the entry of 33 to 50 ms under software GL. 50 ms is the bound it
 * is sized against: 3 times it is 150 ms, well under the gap. Half of it (133 ms) fell under that bound on runs whose steady frame was 50 ms.
 */
const SPIN = 300_000_000;
let spent = 0;
void spent;
const HOLD = [{ when: [{ flag: "freeze", is: true }], hold: ["a"] }];
export function boot(fault) {
    let stage;
    if (fault === "scheduler" || fault === "scheduler-max-heavy") {
        // A scheduler built before the stage, as a page may build one. It leaves out the hold it claims to keep: a heavy scene held by the page's
        // flag would still update. `inspect` reports the holds the page declared, so the check can tell.
        // scheduler: no hold at all. scheduler-max-heavy: room for two heavy scenes, while `inspect` says one.
        const real = createScheduler(fault === "scheduler-max-heavy" ? { maxHeavy: 2 } : {});
        const calls = [];
        window.__calls = calls;
        const broken = {
            ...real,
            register(p) {
                calls.push("register " + p.id);
                real.register(p);
            },
            inspect: () => ({ ...real.inspect(), ...(fault === "scheduler-max-heavy" ? { maxHeavy: 1 } : { holds: HOLD }) }),
        };
        stage = createStage({ headless: q.has("headless"), scheduler: broken });
        if (fault === "scheduler")
            stage.setFlag("freeze", true);
    }
    else {
        // ?never: the view is held while reduced motion is on, so its clock never moves on and the second beat never lands.
        const never = fault === "reduced-collapse" && q.has("never");
        // ?margin=<px>: a test value for the riding canvas; the default is the stage's.
        // ?held: both views are made at load but held by the flag "closed" until a logged input sets the stage value "open" to "on", as the
        // views of a heavy scroll-driven section are built at warm-up and held until a value opens them.
        const holds = [...(never ? [{ when: [{ flag: "reduced", is: true }], hold: ["b"] }] : []), ...(q.has("held") ? [{ when: [{ flag: "closed", is: true }], hold: ["a", "b"] }] : [])];
        const made = createStage({ headless: q.has("headless"), ...(q.has("margin") && { margin: Number(q.get("margin")) }), ...(holds.length > 0 && { holds }) });
        if (q.has("held")) {
            made.setFlag("closed", true);
            made.onValue("open", (v) => made.setFlag("closed", v !== "on"));
        }
        stage = made;
    }
    const colors = [["a", "#c04020"], ["b", "#2080c0"]];
    const handles = new Map();
    const mount = () => {
        for (const [id, hex] of colors) {
            const el = document.getElementById(id);
            if (!el || handles.has(id))
                continue;
            // The fault falls on scene b, except where the page's own markup or element is the fault.
            handles.set(id, stage.view(el, solid(id, hex, fault, id === "b")));
        }
    };
    // ?late: the views are made only when the stage value "open" is "on" (a logged input, as the views of a heavy scroll-driven section open), and taken down on any
    // other value (a seek's reset puts it back first). Without a log that sets it, the page has no view.
    if (q.has("late")) {
        stage.onValue("open", (v) => {
            if (v === "on")
                return mount();
            for (const h of handles.values())
                h.dispose();
            handles.clear();
        });
    }
    else
        mount();
    const cap = document.getElementById("cap");
    if (fault === "page-seek" && cap) {
        // A caption bound to the clock. The planted one also shows a counter off its own timer, so it differs from the clock's.
        stage.bind(cap, "a", "slide", (el, v) => {
            el.style.opacity = String(v);
            el.textContent = planted ? `${v >= 0.5 ? "shown" : "hidden"} ${Math.floor(performance.now() / 50)}` : v >= 0.5 ? "shown" : "hidden"; // motion-kit:not-motion
        });
    }
    const own = document.getElementById("own");
    if (fault === "page-seek" && own && q.has("two")) {
        // ?two: a second element bound to the clock with the same planted counter, so every moment has two differing elements (page-seek --all).
        stage.bind(own, "a", "slide", (el) => {
            el.textContent = planted ? `count ${Math.floor(performance.now() / 50)}` : "count"; // motion-kit:not-motion
        });
    }
    if (fault === "page-seek" && own && q.has("own")) {
        // ?own: a lazy section and a film's start, in small. Work registered at load (a lazy chunk, 1.5 s: longer than the gate takes to open the
        // page, so the check's live play starts while it is pending) shows "loaded" when it lands; then the page
        // makes its own input, the value "go", only outside a replay (a film's start from its IntersectionObserver). A seek holds for the work
        // and makes no input of its own, so page-seek passes only when live play holds for the same work and the seeked page replays the live
        // run's own log.
        own.textContent = "waiting";
        stage.onValue("go", (v) => {
            own.dataset.go = v ?? "";
        });
        // ?slow: the work takes 16 s, longer than a frame wait (FRAME_WAIT_MS, 15 s): the clock held for it is not a stalled stage.
        stage.pending(new Promise((r) => setTimeout(r, q.has("slow") ? 16_000 : 1500)).then(() => {
            own.textContent = "loaded";
            if (!stage.replaying)
                stage.setValue("go", "on");
        }), "own section");
    }
    const host = handles.get("a");
    if ((fault === "endpoint-identity" || fault === "reverse-mirror") && ctx0 && host) {
        const sa = solid("sa", "#c04020", "clean", false).create(ctx0);
        const sb = solid("sb", "#2080c0", "clean", false).create(ctx0);
        // The planted hand-off leaves a 2% residue of A at p = 1: it never gets past 0.916 of the smoothstep, which weighs B at 0.980.
        const def = {
            ...crossfade,
            dur: 30,
            create(ctx) {
                const inner = crossfade.create(ctx);
                return { ...inner, render: (io) => inner.render(fault === "endpoint-identity" && planted ? { ...io, p: Math.min(io.p, 0.916) } : io) };
            },
        };
        stage.handoff(host, { kind: "scene", scene: sa }, { kind: "scene", scene: sb }, def);
    }
    if (fault === "css-animated" && q.has("stale")) {
        // The stage's read of the opacity is one read late: getComputedStyle answers for view a's placeholder with the opacity it had one read ago.
        const a = document.getElementById("a");
        const real = window.getComputedStyle.bind(window);
        const prev = new Map();
        window.getComputedStyle = ((el, pseudo) => {
            const cs = real(el, pseudo);
            if (el !== a)
                return cs;
            const old = prev.get(el) ?? cs.opacity;
            prev.set(el, cs.opacity);
            return new Proxy(cs, {
                get: (t, k) => (k === "opacity" ? old : typeof t[k] === "function" ? t[k].bind(t) : t[k]),
            });
        });
    }
    if (fault === "swim") {
        // A box read before the page's writes: the placeholder's own method answers with the box it had one read ago.
        const el = document.getElementById("a");
        const real = Element.prototype.getBoundingClientRect;
        let prev = null;
        el.getBoundingClientRect = () => {
            const now = real.call(el);
            const out = prev ?? now;
            prev = now;
            return out;
        };
    }
}
