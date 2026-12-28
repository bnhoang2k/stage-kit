import { DEFAULT_GRADE, mergeGrade } from "../finish/stock.js";
import { drawCopy } from "./copy.js";
// advance() during a transition sets speed = 3.5.
export const SPEED_UP = 3.5;
// A reverse transition runs at dur*0.55 with p mirrored.
export const REVERSE_SCALE = 0.55;
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
/** `deliver` runs once for a queued press when the run ends, and at once for a press while idle. */
export function createRunCore(dur, deliver) {
    if (!(dur > 0))
        throw new RangeError("a hand-off needs a dur above 0");
    let u = 0;
    let dir = 1;
    let speed = 1;
    let queued = 0;
    let active = true;
    let pinned = false;
    const p = () => (dir === 1 ? u : 1 - u);
    return {
        get p() {
            return p();
        },
        get dir() {
            return dir;
        },
        get speed() {
            return speed;
        },
        get queued() {
            return queued;
        },
        get active() {
            return active;
        },
        press() {
            if (!active) {
                deliver();
                return;
            }
            speed = SPEED_UP;
            if (dir === -1) {
                // An interruption is acceleration, never a skip or a dropped input. A press in a reverse run
                // turns it forward again from the same p and queues nothing: the run itself is the step.
                dir = 1;
                u = 1 - u;
                queued = 0;
                return;
            }
            queued = 1;
        },
        back() {
            if (active) {
                // The run turns round where it is: p stays put and runs down. The queued step is withdrawn.
                speed = SPEED_UP;
                queued = 0;
                if (dir === 1) {
                    u = 1 - u;
                    dir = -1;
                }
                return;
            }
            if (p() <= 0)
                return;
            dir = -1;
            u = 0;
            speed = 1;
            active = true;
        },
        step(dt) {
            if (!active || pinned || !(dt > 0))
                return false;
            const len = dir === 1 ? dur : dur * REVERSE_SCALE;
            u = clamp01(u + (dt * speed) / len);
            if (u < 1)
                return false;
            active = false;
            speed = 1;
            if (queued > 0) {
                queued = 0;
                deliver();
            }
            return true;
        },
        pin(to, d) {
            if (to === null) {
                pinned = false;
                return;
            }
            pinned = true;
            active = true;
            u = clamp01(to);
            if (d !== undefined)
                dir = d;
        },
        reset() {
            u = 0;
            dir = 1;
            speed = 1;
            queued = 0;
            active = true;
            pinned = false;
        },
    };
}
const lerp = (a, b, p) => a * (1 - p) + b * p;
/**
 * The view's grade during a run: every number lerped by p between the two sides' grades, so p = 0 is A's and p = 1 is B's exactly.
 * Known limit: `tone` is a name, not a number, so it switches at p = 0.5.
 */
export function blendGrade(a, b, p) {
    return {
        exposure: lerp(a.exposure, b.exposure, p),
        light: {
            contrast: lerp(a.light.contrast, b.light.contrast, p),
            saturation: lerp(a.light.saturation, b.light.saturation, p),
            split: lerp(a.light.split, b.light.split, p),
        },
        tone: p < 0.5 ? a.tone : b.tone,
        contrast: lerp(a.contrast, b.contrast, p),
        saturation: lerp(a.saturation, b.saturation, p),
        lift: lerp(a.lift, b.lift, p),
        gain: lerp(a.gain, b.gain, p),
        vignette: lerp(a.vignette, b.vignette, p),
        grain: lerp(a.grain, b.grain, p),
        bloom: {
            threshold: lerp(a.bloom.threshold, b.bloom.threshold, p),
            strength: lerp(a.bloom.strength, b.bloom.strength, p),
            radius: lerp(a.bloom.radius, b.bloom.radius, p),
        },
    };
}
export function createHandoffs(host) {
    // One run per view. A run owns its view's picture from `add` until it is replaced or the view goes, so the view never
    // snaps back to its own scene: a finished run keeps drawing its end side alone.
    const runs = new Map();
    const slotFor = () => ({ target: null, box: null, grade: mergeGrade(DEFAULT_GRADE, {}), answer: null });
    function freeSlot(at, slot) {
        if (slot.target)
            host.free(at, slot.target);
        slot.target = null;
        slot.box = null;
    }
    function texture(side, slot) {
        if (side.kind === "still")
            return side.texture;
        if (side.kind === "scene")
            return slot.target?.texture ?? null;
        return null;
    }
    /**
     * Steps one scene side: its target follows the view's, it gets its enter or exit progress, then it updates and draws. `begin` runs before its draw.
     * With `keep` its picture stands, so an answer of `same` draws nothing; returns true then.
     */
    function runScene(e, side, slot, role, p, v, dt, draw, keep, begin) {
        if (side.kind !== "scene")
            return false;
        const w = v.target.width;
        const h = v.target.height;
        if (!slot.target)
            slot.target = host.ctx(e.at).target(w, h);
        else if (slot.target.width !== w || slot.target.height !== h)
            slot.target.setSize(w, h);
        const target = slot.target;
        const renderer = host.ctx(e.at).renderer;
        // The side's own grade calls land in its own slot, never in the view's grade.
        const s = host.frameState(e.at, dt, (values) => {
            slot.grade = mergeGrade(slot.grade, values);
        }, side.scene);
        let phase = "update";
        return host.span(e.at, () => phase, target, () => {
            // Both sides re-layout when the view's box changes, as a view's own scene does.
            if (!slot.box || slot.box.w !== v.box.w || slot.box.h !== v.box.h)
                side.scene.resize?.(v.box);
            slot.box = v.box;
            if (role === "exit")
                side.scene.exit?.(p, s);
            else
                side.scene.enter?.(p, s);
            slot.answer = side.scene.update(s) || null;
            if (!draw)
                return false;
            if (keep && slot.answer?.same === true)
                return true;
            begin();
            phase = "render";
            // The target is cleared like a view's own: colour, depth and stencil.
            renderer.setClearColor(0x000000, 0);
            renderer.clear(true, true, true);
            side.scene.render(target, s);
            return false;
        });
    }
    function frameOne(e, dt, reduced, draw) {
        const v = host.view(e.at);
        e.stepped = v !== null;
        if (!v)
            return;
        // Reduced motion cuts: the run steps to its end at once (p 1 forward, 0 reverse) and a queued press is delivered.
        e.core.step(reduced ? Infinity : dt);
        const p = e.core.p;
        // A running hand-off steps both sides. A finished one draws its end side alone and frees the other.
        const live = e.core.active ? [true, true] : p >= 1 ? [false, true] : [true, false];
        const end = p >= 1 ? 1 : 0;
        const last = end === 1 ? e.to : e.from;
        // A finished one's picture stands while its scene answers `same`, as a view's own does (stage.ts, step 5).
        const keep = e.done && !e.core.active && !v.stale && last.kind === "scene" && !host.shared(e.at, last.scene);
        let begun = false;
        const begin = () => {
            if (!begun)
                host.draws(e.at);
            begun = true;
        };
        let stands = false;
        if (live[0])
            stands = runScene(e, e.from, e.slots[0], "exit", p, v, dt, draw, keep, begin);
        else
            freeSlot(e.at, e.slots[0]);
        if (live[1])
            stands = runScene(e, e.to, e.slots[1], "enter", p, v, dt, draw, keep, begin);
        else
            freeSlot(e.at, e.slots[1]);
        host.answered(e.at, e.core.active ? null : last.kind === "scene" ? e.slots[end].answer : { same: true });
        host.setGrade(e.at, blendGrade(e.slots[0].grade, e.slots[1].grade, p));
        // A hidden step of a seek stops here: the run's own draw is the last step's.
        e.done = draw && !e.core.active;
        if (!draw)
            return;
        if (!e.inst) {
            const ctx = host.ctx(e.at);
            e.inst = host.span(e.at, "create", null, () => e.def.create(ctx));
        }
        const inst = e.inst;
        inst.page?.(p, e.from, e.to);
        if (stands)
            return;
        begin();
        const A = live[0] ? texture(e.from, e.slots[0]) : null;
        const B = live[1] ? texture(e.to, e.slots[1]) : null;
        const t = host.now();
        const r = host.ctx(e.at).renderer;
        host.span(e.at, "render", v.target, () => {
            r.setClearColor(0x000000, 0);
            r.clear(true, true, true);
            if (e.solo !== null)
                drawCopy(r, e.solo === 0 ? A : B, v.target);
            else
                inst.render({ A, B, p, out: v.target, a: e.from, b: e.to, box: v.box, t });
        });
    }
    /** A run that threw is logged once and dropped. Its view falls back to its own scene. */
    function fail(e, err) {
        console.error(`stage-kit: hand-off "${e.def.id}" failed in view "${e.at}": ${err instanceof Error ? err.message : String(err)}`);
        for (const slot of e.slots)
            freeSlot(e.at, slot);
        if (runs.get(e.at) === e)
            runs.delete(e.at);
        host.redraw(e.at);
    }
    const moves = (e) => e.core.active && e.stepped;
    return {
        add(at, from, to, def) {
            const deliver = () => {
                // A queued press becomes one forward step of the view's beat clock, when the second side is a scene.
                if (to.kind === "scene")
                    host.advance(at);
            };
            const core = createRunCore(def.dur, deliver);
            const slots = [slotFor(), slotFor()];
            const old = runs.get(at);
            if (old) {
                // A side the new run shares with the old one (the same instance) keeps its target and grade; the rest are freed.
                const taken = [false, false];
                [from, to].forEach((side, i) => {
                    if (side.kind !== "scene")
                        return;
                    for (const j of [0, 1]) {
                        const o = j === 0 ? old.from : old.to;
                        if (!taken[j] && o.kind === "scene" && o.scene === side.scene) {
                            slots[i] = old.slots[j];
                            taken[j] = true;
                            return;
                        }
                    }
                });
                for (const j of [0, 1])
                    if (!taken[j])
                        freeSlot(at, old.slots[j]);
            }
            const e = { at, from, to, def, inst: null, core, slots, stepped: false, done: false, solo: null };
            runs.set(at, e);
            return {
                get p() {
                    return core.p;
                },
                get queued() {
                    return core.queued;
                },
                press: () => core.press(),
                back: () => core.back(),
            };
        },
        owns: (at) => runs.has(at),
        scenes(at) {
            const e = runs.get(at);
            return e ? [e.from, e.to].flatMap((side) => (side.kind === "scene" ? [side.scene] : [])) : [];
        },
        frame(dt, reduced = false, draw = true) {
            for (const e of [...runs.values()]) {
                try {
                    frameOne(e, dt, reduced, draw);
                }
                catch (err) {
                    fail(e, err);
                }
            }
        },
        pin(id, u, reverse) {
            let hit = false;
            for (const e of runs.values()) {
                if (e.def.id !== id)
                    continue;
                e.core.pin(u, reverse ? -1 : 1);
                hit = true;
            }
            return hit;
        },
        reset() {
            for (const e of runs.values()) {
                e.core.reset();
                for (const slot of e.slots)
                    slot.grade = mergeGrade(DEFAULT_GRADE, {});
                const scenes = new Set();
                for (const side of [e.from, e.to])
                    if (side.kind === "scene")
                        scenes.add(side.scene);
                for (const scene of scenes) {
                    try {
                        host.span(e.at, "update", null, () => scene.reset?.());
                    }
                    catch (err) {
                        fail(e, err);
                    }
                }
            }
        },
        solo(id, side) {
            let hit = false;
            for (const e of runs.values()) {
                if (e.def.id !== id)
                    continue;
                e.solo = side;
                e.done = false;
                hit = true;
            }
            return hit;
        },
        drop(at) {
            runs.delete(at);
        },
        seconds(at) {
            const e = runs.get(at);
            return e ? e.core.p * e.def.dur : null;
        },
        running: () => [...runs.values()].some(moves),
        stepped: (at) => runs.get(at)?.stepped === true,
        state: () => [...runs.values()].map((e) => ({ id: e.def.id, at: e.at, p: e.core.p, dir: e.core.dir, queued: e.core.queued, active: e.core.active, running: moves(e), dur: e.def.dur })),
    };
}
