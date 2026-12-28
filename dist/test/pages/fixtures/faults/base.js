import "../no-float.js";
import { createLens, createScheduler, createStage, crossfade } from "../../../../src/index.js";
/** Pages that plant a fault are also run with `?ok`: the same page with nothing planted, which must pass. */
const q = new URLSearchParams(location.search);
const planted = !q.has("ok");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
/** Every frame of the page says it comes 1/60 s after the one before it, whatever it took. */
function even() {
    const w = window;
    const from = w.__stageOriginals ?? window;
    const real = from.requestAnimationFrame.bind(window);
    let last = 0;
    let n = 0;
    from.requestAnimationFrame = (cb) => real((now) => {
        if (now !== last)
            n++;
        last = now;
        cb((n * 1000) / 60);
    });
}
if (q.has("rounding"))
    even();
/** The visitor's system asks for reduced motion. ?calm=view (reduced-collapse): the page then has no view b, also when the wish changes while it is open.
 * ?calm=fails: the scene of view b then fails as it is made. */
const calmly = matchMedia("(prefers-reduced-motion: reduce)");
/** One cue with every field the sheet wants; `src` is left out for the `cue-source` fault. */
const CUE = { id: "slide", role: "lead", start: 0, dur: 1, ease: "linear", motion: "slides in", rel: "none" };
function sheet(id, withSrc, two = false) {
    // `?brief`: the beat of view a is over in 0.02 s, before a check that opened the page can look, and that of view b runs 4 s.
    // `?rounding`: the beats run 2.4 s. The 72 steps of 1/60 s to their middle add up to a little more than 1.2 s, so a frame there counts as past it.
    const cue = { ...CUE, ...(withSrc && { src: "test fixture: the gate's fault page" }), ...(q.has("brief") && { dur: id === "a" ? 0.02 : 4 }), ...(q.has("rounding") && { dur: 2.4 }) };
    // `?input` (lens-focus): no beat plays by itself. ?input=<view> (lens-speed): none of that view's does.
    if (q.has("input") && ["", id].includes(q.get("input")))
        return { scene: id, beats: [{ id: "only", drive: "input", cues: [cue] }] };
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
    // ?pair (hdr-headroom): both views have a lamp, and only b's is clamped.
    const lit = fault === "hdr-headroom" && (breaks || q.has("pair"));
    return {
        id,
        // The scheduler faults need a heavy scene: `a` (and `b` too, for the maxHeavy fault). ?heavy: both, so the scheduler draws one of them at a time.
        cost: (fault === "scheduler" && id === "a") || fault === "scheduler-max-heavy" || q.has("heavy") ? "heavy" : "light",
        sheet: sheet(id, !(breaks && fault === "cue-source"), fault === "scrub-symmetry" || fault === "hdr-headroom" || (fault === "reduced-collapse" && (q.has("two") || q.has("hold") || q.has("never")))),
        // ?eight=<id> (hdr-headroom): that view's target holds 8 bits, and its light is not read. The other view has the lamp.
        ...(q.get("eight") === id && { resample: true, lights: [{ x: 0.5, y: 0.5 }] }),
        // The second light is lit only in the second beat, so a read in the first beat would not find it.
        ...(lit && { lights: [{ x: 0.5, y: 0.5 }, { x: 0.2, y: 0.2, beats: ["second"] }, ...(q.has("ghost") ? [{ x: 0.8, y: 0.8, beats: ["nope"] }] : [])] }),
        create(ctx) {
            if (id === "b" && q.get("calm") === "fails" && calmly.matches)
                throw new Error("planted: no such motion");
            ctx0 ??= ctx;
            const THREE = ctx.THREE;
            const scene = new THREE.Scene();
            const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2);
            camera.position.z = 1;
            // seek-twice: a colour from Math.random, so two fresh pages draw two pictures.
            const color = breaks && fault === "seek-twice" && !q.has("handoff") ? new THREE.Color(Math.random(), Math.random(), Math.random()) : new THREE.Color(hex);
            const base = new THREE.MeshBasicMaterial({ color });
            scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), base));
            const tint = new THREE.Color(0xe0e060);
            let own = 0;
            let glide = 0;
            let live = null;
            let later = null;
            let spun = false;
            /** Whether the view was first shown under reduced motion (?shown). */
            let calm = null;
            /** What the next draw would show, and what the last one showed. */
            const look = () => [...base.color.toArray(), later?.visible, live !== null].join();
            let drawn = "";
            const physical = () => {
                const m = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.2), new THREE.MeshPhysicalMaterial({ color: 0x40c0a0, clearcoat: 1, sheen: 1, iridescence: 1 }));
                m.position.z = 0.5;
                scene.add(m);
                return m;
            };
            if (lit) {
                // A lamp at the declared light. The planted fault clamps its output to 1.0.
                const lamp = new THREE.MeshBasicMaterial();
                lamp.color.setScalar(breaks && planted ? 1 : 4);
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
                    calm ??= s.reduced;
                    // ?shown: the scene picks its motion once, when it is first shown. The planted one then never stops under reduced motion; ?ok, never without it.
                    const turns = q.has("shown") ? calm === planted : planted && s.reduced && (!q.has("hold") || s.beat === 0);
                    if (breaks && fault === "reduced-collapse" && turns)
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
                    // ?top: only while the window is at the top of the page.
                    if (breaks && fault === "stock-drift")
                        s.grade({ grain: q.has("top") && scrollY > 0 ? 0.02 : 0.12 });
                    if (breaks && fault === "renderer-hygiene" && !q.has("handoff"))
                        breakRender(ctx);
                    // As a well-behaved scene does: once its last beat has ended and its picture is drawn it says so, and the page can come to rest. A scene
                    // whose fault moves it goes on drawing. `?cut` gives its own answers above.
                    if (fault === "scrub-symmetry" && q.has("cut"))
                        return answer;
                    return (s.p.at(-1) ?? 0) >= 1 && look() === drawn ? { same: true } : undefined;
                },
                render(target) {
                    if (breaks && fault === "no-screen-writes") {
                        // Draws to the canvas itself, then binds the view's target again, so no renderer setting is left changed.
                        ctx.renderer.setRenderTarget(null);
                        ctx.renderer.render(scene, camera);
                    }
                    ctx.renderer.setRenderTarget(target);
                    ctx.renderer.render(scene, camera);
                    drawn = look();
                },
                dispose() { },
            };
        },
    };
}
/** Wraps renderer.render and does not put it back. */
function breakRender(ctx) {
    const real = ctx.renderer.render;
    ctx.renderer.render = function (...a) {
        real.apply(this, a);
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
/**
 * A board at z = -4 before a camera at the origin, drawn through a lens focused on it. The planted fault focuses at 12, which leaves the board a
 * blur of 0.01 * |1 - 12 / 4| = 0.02 of the frame's height. ?soft: the shot says the blur is on purpose. ?out: the board stands out of the frame.
 * ?nan: the aperture is no number, so the blur is none either.
 * `off` says when the focus is left at 12, from the progress of the hand-off that runs the scene (null with none).
 */
function lensed(id, off) {
    return {
        id,
        // ?pair: two heavy views, so the scheduler holds the second while both are in the window.
        cost: q.has("pair") ? "heavy" : "light",
        // ?second (lens-speed): two beats, and the scene draws its lens only from the second.
        sheet: sheet(id, true, q.has("second")),
        create(ctx) {
            ctx0 ??= ctx;
            lensCtx = ctx;
            const THREE = ctx.THREE;
            const scene = new THREE.Scene();
            const camera = new THREE.PerspectiveCamera(40, 1.5, 0.1, 40);
            const subject = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ color: 0x2080c0 }));
            subject.position.set(q.has("out") ? 100 : 0, 0, -4);
            scene.add(subject);
            const lens = createLens(ctx);
            // ?nested (lens-speed): the shot joins its plate itself, and draws a second lens of the same place while it does.
            const inner = q.has("nested") ? createLens(ctx) : null;
            let spare = null;
            const place = (into) => {
                ctx.renderer.setRenderTarget(into);
                ctx.renderer.clear(true, true, true);
                ctx.renderer.render(scene, camera);
            };
            const join = (plate) => {
                const lens2 = inner;
                place(lens2.layer("main", plate.width, plate.height));
                spare ??= ctx.target(plate.width, plate.height);
                ctx.renderer.setRenderTarget(spare);
                lens2.draw(spare, { t, camera, subject, aperture: 0.01, halation: 0, edges: 0 });
                // A flat plate 4 from the camera: what it shows is no matter, only that two lenses were drawn.
                ctx.renderer.setRenderTarget(plate);
                ctx.renderer.setClearColor(0x2080c0, 4);
                ctx.renderer.clear(true, false, false);
                ctx.renderer.setClearColor(0x000000, 0);
            };
            let t = 0;
            let beat = 0;
            let p = null;
            const inst = {
                camera,
                exit: (at) => void (p = at),
                enter: (at) => void (p = at),
                reset: () => void (p = null),
                update(s) {
                    t = s.t;
                    beat = s.beat;
                    // Once its beat has ended the scene is still, and the page can come to rest. Not under a hand-off, whose progress moves the focus; ?side: view
                    // a's scene is still there too, so view a rests while the hand-off draws a's scene for view b.
                    return (q.has("side") || !q.has("handoff")) && (s.p.at(-1) ?? 0) >= 1 ? { same: true } : undefined;
                },
                render(target) {
                    if (q.has("second") && beat === 0)
                        return place(target);
                    if (!inner)
                        place(lens.layer("main", target.width, target.height));
                    // Back to the view's own target, as the stage bound it: the lens puts back what it finds.
                    ctx.renderer.setRenderTarget(target);
                    lens.draw(target, { t, camera, subject, aperture: q.has("nan") ? NaN : 0.01, halation: 0, edges: 0, soft: q.has("soft"), ...(off(p) && { focus: { distance: 12 } }), ...(inner && { join }) });
                },
                dispose: () => (inner?.dispose(), lens.dispose()),
            };
            lensScenes.set(id, inst);
            return inst;
        },
    };
}
/** The context of the last lens scene made: a hand-off's sides are made with their own view's, which frees their targets with that view. */
let lensCtx = null;
/** Each lens scene made, by id (?side). */
const lensScenes = new Map();
/** ?handoff=<p>: where the hand-off is out of focus (0.5 left out). */
const offAtBlur = (p) => p !== null && Math.abs(p - Number(q.get("handoff") || 0.5)) < 0.1;
const HOLD = [{ when: [{ flag: "freeze", is: true }], hold: ["a"] }];
/** ?slowframe (lens-speed): no frame callback, the stage's or the gate's, runs before this time. */
let framesHeldUntil = 0;
function holdableFrames() {
    const w = window;
    // Under the gate the kit asks for its frames through the originals.
    const from = w.__stageOriginals ?? window;
    const raf = from.requestAnimationFrame.bind(window);
    from.requestAnimationFrame = (cb) => raf(function run(t) {
        if (performance.now() < framesHeldUntil)
            raf(run);
        else
            cb(t);
    });
}
/** Makes the page of `fault` and returns its stage. */
export function boot(fault) {
    if (q.has("slowframe"))
        holdableFrames();
    // ?below: view b stands below the first window. ?tall: each view is as tall as the window, and stands a window's
    // height under the one before, however tall the window is.
    if (q.has("below"))
        document.getElementById("b").style.top = "2000px";
    if (q.has("tall"))
        for (const [i, id] of ["a", "b"].entries())
            document.getElementById(id).style.cssText = `top: ${i * 200}vh; height: 100vh`;
    // ?nopoint: the page has broken the browser's own answer to "what is painted here", so the one check that asks cannot run.
    if (q.has("nopoint"))
        document.elementsFromPoint = () => { throw new Error("planted: no answer"); };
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
        // ?closes: view b is drawn at load, and held from the moment a logged input sets the stage value "shut" to "on".
        const holds = [...(never ? [{ when: [{ flag: "reduced", is: true }], hold: ["b"] }] : []), ...(q.has("held") ? [{ when: [{ flag: "closed", is: true }], hold: ["a", "b"] }] : []), ...(q.has("closes") ? [{ when: [{ flag: "shut", is: true }], hold: ["b"] }] : [])];
        const made = createStage({ headless: q.has("headless"), ...(q.has("margin") && { margin: Number(q.get("margin")) }), ...(holds.length > 0 && { holds }) });
        if (q.has("held")) {
            made.setFlag("closed", true);
            made.onValue("open", (v) => made.setFlag("closed", v !== "on"));
        }
        if (q.has("closes"))
            made.onValue("shut", (v) => made.setFlag("shut", v === "on"));
        stage = made;
    }
    const colors = [["a", "#c04020"], ["b", "#2080c0"]];
    const handles = new Map();
    // ?scroll (lens-speed): view b stands below the first window, and is made only once it is scrolled to, as a heavy section mounts late.
    // ?grows: the page is short, and adds the section view b stands in once its bottom is reached. ?endless: it adds one every time.
    const grows = q.has("grows") || q.has("endless");
    let unmade = q.has("scroll") || grows ? document.getElementById("b") : null;
    const mount = () => {
        for (const [id, hex] of colors) {
            const el = document.getElementById(id);
            if (!el || handles.has(id) || el === unmade)
                continue;
            // ?coarse (lens-speed): view b is made only on a 1x screen, so one load of the page lists it and another does not.
            if (id === "b" && q.has("coarse") && devicePixelRatio !== 1)
                continue;
            if (id === "b" && q.get("calm") === "view" && calmly.matches)
                continue;
            // The fault falls on scene b, except where the page's own markup or element is the fault.
            // ?handoff: a hand-off owns view b, and only its middle is out of focus, so b's own scene and both sides are sharp elsewhere.
            // ?pair: view a has a lens too, focused on its board. ?both (lens-speed): it has one, and the scheduler holds neither view.
            // ?side: view a has one too, out of focus only while view b's hand-off draws it at the blurred moment.
            const def = fault === "lens-focus" && (id === "b" || q.has("pair") || q.has("both") || q.has("side")) ? lensed(id, id === "a" && q.has("side") ? offAtBlur : () => id === "b" && planted && !q.has("handoff")) : solid(id, hex, fault, id === (q.get("eight") === "b" ? "a" : "b"));
            // ?slow-scene=<ms>: view b's scene is that long in the making, as one that waits for its model.
            const slow = id === "b" ? Number(q.get("slow-scene")) : 0;
            handles.set(id, stage.view(el, slow ? { ...def, create: (ctx) => wait(slow).then(() => def.create(ctx)) } : def));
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
    if (grows && unmade) {
        const b = unmade;
        b.style.display = "none";
        document.body.style.height = "1400px";
        addEventListener("scroll", () => {
            const tall = document.documentElement.scrollHeight;
            if (scrollY < tall - innerHeight || (tall > 2000 && !q.has("endless")))
                return;
            b.style.display = "";
            document.body.style.height = `${tall + 1600}px`;
        });
    }
    if (unmade) {
        unmade.style.top = "2000px";
        new IntersectionObserver((entries, watch) => {
            if (!entries.some((e) => e.isIntersecting))
                return;
            watch.disconnect();
            unmade = null;
            // ?lazy (lens-speed): the section's code arrives a second later, as pending work.
            if (!q.has("lazy"))
                return mount();
            // ?slowframe: and no frame comes for a second after its view is made, so the stage has not measured the view's box.
            const made = () => {
                mount();
                if (q.has("slowframe"))
                    framesHeldUntil = performance.now() + 1000;
            };
            stage.pending(new Promise((r) => setTimeout(r, 1000)).then(made), "lazy section");
        }).observe(unmade);
    }
    if (q.get("calm") === "view") {
        calmly.addEventListener("change", () => {
            handles.get("b")?.dispose();
            handles.delete("b");
            mount();
        });
    }
    // ?above=<ms>: something late, with no size until then, comes above the views and pushes them out of the window. ?above=scroll: at the first scroll.
    // ?above=read<n>: as the gate reads its picture number n.
    if (q.has("above")) {
        const scrolled = () => new Promise((r) => addEventListener("scroll", r, { once: true }));
        /** Resolves when the gate reads a picture of a view for the `n`th time. */
        const read = (n) => new Promise((r) => {
            const w = window;
            const target = w.__stage.target;
            w.__stage.target = (id) => (--n === 0 && r(), target(id));
        });
        const when = q.get("above");
        void (when === "scroll" ? scrolled() : when.startsWith("read") ? read(Number(when.slice(4))) : wait(Number(when))).then(() => (document.body.style.cssText += "; position: relative; top: 1500px"));
    }
    // ?load=<ms>: work of the page's own that no view waits for. ?picture=<ms>: the browser itself has not loaded the page before then, as with a slow
    // picture on it (a frame whose document stands open holds the page's `load` the same way).
    if (q.has("load"))
        stage.pending(wait(Number(q.get("load"))), "a slow load");
    if (q.has("picture")) {
        const slow = document.body.appendChild(document.createElement("iframe")).contentDocument;
        slow.open();
        void wait(Number(q.get("picture"))).then(() => slow.close());
    }
    const cap = document.getElementById("cap");
    if (fault === "page-seek" && cap) {
        // A caption bound to the clock. The planted one also shows a counter off its own timer, so it differs from the clock's.
        // ?rounding: live play is a rounding error ahead of a seek, as when it added up the same time in another order. Its frames are `even`, so one
        // stands on the middle of the beat.
        stage.bind(cap, "a", "slide", (el, at) => {
            const v = q.has("rounding") && !stage.replaying ? at + 1e-9 : at;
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
        // ?pressed: a logged input makes it, by setting the stage value "cut" to "on".
        const def = {
            ...crossfade,
            dur: 4,
            create(ctx) {
                const inner = crossfade.create(ctx);
                return { ...inner, render: (io) => inner.render(fault === "endpoint-identity" && planted ? { ...io, p: Math.min(io.p, 0.916) } : io) };
            },
        };
        const make = () => void stage.handoff(host, { kind: "scene", scene: sa }, { kind: "scene", scene: sb }, def);
        if (q.has("pressed"))
            stage.onValue("cut", (v) => void (v === "on" && make()));
        else
            make();
    }
    if ((fault === "seek-twice" || fault === "renderer-hygiene" || fault === "clean") && q.has("handoff") && ctx0 && host) {
        // ?handoff=<s>: a hand-off of that many seconds runs in view a from load, longer than any beat of the page, and the fault lies in it past its half:
        // seek-twice draws it at a progress of its own each time, renderer-hygiene breaks its rule there.
        const made = ctx0;
        const sides = ["#c04020", "#2080c0"].map((hex, i) => ({ kind: "scene", scene: solid(`s${i}`, hex, "clean", false).create(made) }));
        const late = (io) => planted && io.p > 0.6;
        stage.handoff(host, sides[0], sides[1], {
            ...crossfade,
            dur: Number(q.get("handoff")),
            create(ctx) {
                const inner = crossfade.create(ctx);
                return {
                    ...inner,
                    render(io) {
                        if (fault === "renderer-hygiene" && late(io))
                            breakRender(made);
                        inner.render(fault === "seek-twice" && late(io) ? { ...io, p: Math.random() } : io);
                    },
                };
            },
        });
    }
    const framed = handles.get("b");
    if (fault === "lens-focus" && q.has("handoff") && lensCtx && framed) {
        // ?handoff=<p>: where the second side is out of focus (0.5 left out). ?throws=<p>: the hand-off throws when a seek or a still draws it there.
        // ?later: the hand-off is made only when a logged input sets the stage value "cut" to "on".
        // ?swap: the first hand-off is sharp throughout, and that input replaces it with one, "second", that is out of focus. ?removed: it takes view b down.
        // ?side: the first side is view a's own live scene, and the second has no lens, so all that view b's picture reports comes from a scene of another view.
        const side = q.has("side") ? lensScenes.get("a") : undefined;
        const from = side ?? lensed("sa", () => false).create(lensCtx);
        const to = (side ? solid("sb", "#2080c0", "clean", false) : lensed("sb", offAtBlur)).create(lensCtx);
        const def = {
            ...crossfade,
            dur: 30,
            create(ctx) {
                const inner = crossfade.create(ctx);
                return {
                    ...inner,
                    render(io) {
                        if (q.has("throws") && stage.replaying && Math.abs(io.p - Number(q.get("throws"))) < 0.02)
                            throw new Error("planted: the hand-off throws");
                        inner.render(io);
                    },
                };
            },
        };
        let made = false;
        const make = () => {
            if (made)
                return;
            made = true;
            stage.handoff(framed, { kind: "scene", scene: from }, { kind: "scene", scene: to }, q.has("swap") ? { ...def, id: "second" } : def);
        };
        if (q.has("swap")) {
            const sharp = lensed("sc", () => false).create(lensCtx);
            stage.handoff(framed, { kind: "scene", scene: from }, { kind: "scene", scene: sharp }, def);
        }
        if (q.has("removed"))
            stage.onValue("cut", (v) => void (v === "on" && framed.dispose()));
        if (q.has("later") || q.has("swap"))
            stage.onValue("cut", (v) => void (v === "on" && make()));
        else
            make();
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
    return stage;
}
