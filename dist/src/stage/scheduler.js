/**
 * Decides each frame which participants update, hold or park.
 * Holds and admissions are data: every `when` condition must be true for a rule to apply.
 */
export function createScheduler(opts) {
    const maxHeavy = opts.maxHeavy ?? 1;
    const holds = opts.holds ?? [];
    const admissions = opts.admissions ?? [];
    for (const h of holds) {
        if (h.when.length === 0)
            throw new Error("scheduler: a hold needs at least one condition");
    }
    for (const a of admissions) {
        if (a.when.length === 0)
            throw new Error("scheduler: an admission needs at least one condition");
    }
    const participants = new Map();
    const flags = new Map();
    const on = new Map();
    const holds_ = (c) => {
        if ("flag" in c)
            return (flags.get(c.flag) ?? false) === c.is;
        const isOn = participants.has(c.participant) && (on.get(c.participant) ?? false);
        return c.state === "on" ? isOn : !isOn;
    };
    const allTrue = (when) => when.every(holds_);
    const watchers = new Set();
    const changed = () => {
        for (const fn of [...watchers])
            fn();
    };
    return {
        register(p) {
            if (participants.has(p.id))
                throw new Error(`scheduler: duplicate participant "${p.id}"`);
            participants.set(p.id, p);
        },
        unregister(id) {
            const had = participants.delete(id);
            on.delete(id);
            // It may have been the heavy one, or the actor a hold waits on: the views it kept from updating can go now.
            if (had)
                changed();
        },
        setFlag(name, v) {
            const was = flags.get(name);
            flags.set(name, v);
            if (was !== v)
                changed();
        },
        setOn(id, v) {
            const was = on.get(id);
            on.set(id, v);
            if (was !== v)
                changed();
        },
        onChange(fn) {
            watchers.add(fn);
            return () => void watchers.delete(fn);
        },
        frame({ visible, far, hidden, order }) {
            const out = [];
            const contenders = [];
            const named = (order ?? []).map((id) => participants.get(id)).filter((p) => p !== undefined);
            const first = new Set(named);
            for (const p of [...new Set(named), ...[...participants.values()].filter((q) => !first.has(q))]) {
                const index = out.length;
                if (hidden) {
                    out.push({ id: p.id, mode: "hold", reason: "hidden" });
                }
                else if (p.kind === "view" && far.has(p.id)) {
                    out.push({ id: p.id, mode: "park", reason: "offscreen" });
                }
                else if (p.kind === "view" && !visible.has(p.id)) {
                    out.push({ id: p.id, mode: "hold", reason: "offscreen" });
                }
                else if (p.kind === "actor" && !on.get(p.id)) {
                    out.push({ id: p.id, mode: "hold" });
                }
                else if (holds.some((h) => h.hold.includes(p.id) && allTrue(h.when))) {
                    out.push({ id: p.id, mode: "hold", reason: "held" });
                }
                else {
                    out.push({ id: p.id, mode: "update" });
                    if (p.cost === "heavy")
                        contenders.push({ index, p });
                }
            }
            // Highest priority first; Array.sort is stable, so ties keep the order above (`order`, then registration).
            contenders.sort((a, b) => b.p.priority - a.p.priority);
            for (const c of contenders.slice(maxHeavy)) {
                out[c.index] = { id: c.p.id, mode: "hold", reason: "held" };
            }
            return out;
        },
        isHeld(id) {
            return holds.some((h) => h.hold.includes(id) && allTrue(h.when));
        },
        admits(kind, id) {
            return !admissions.some((a) => a.kind === kind && a.deny.includes(id) && allTrue(a.when));
        },
        inspect() {
            return {
                maxHeavy,
                holds: holds.map((h) => ({ when: [...h.when], hold: [...h.hold] })),
                admissions: admissions.map((a) => ({ ...a, when: [...a.when], deny: [...a.deny] })),
                flags: Object.fromEntries(flags),
                participants: [...participants.values()].map((p) => ({ id: p.id, cost: p.cost, kind: p.kind, on: on.get(p.id) ?? false })),
            };
        },
    };
}
