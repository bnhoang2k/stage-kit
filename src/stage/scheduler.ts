import type { Admission, Condition, Cost, Decision, Hold, Participant } from "../types.js";

export type Scheduler = {
  register(p: Participant): void;
  unregister(id: string): void;
  setFlag(name: string, v: boolean): void;
  setOn(id: string, on: boolean): void;
  /**
   * The decisions for one frame. `order` (optional) is the order to decide in and to break priority ties in: the ids it names first, in its order,
   * then every other participant in registration order. The stage passes its views in document order, so no tie depends on when a view registered.
   */
  frame(input: { visible: Set<string>; far: Set<string>; hidden: boolean; reduced: boolean; order?: readonly string[] }): Decision[];
  admits(kind: "build" | "engine", id: string): boolean;
  /** True when a hold whose conditions are all true names `id` now. The stage steps a page player only while its id is not held. */
  isHeld(id: string): boolean;
  /** What the scheduler holds now, read-only and copied: the gate's `scheduler` check judges the frame's decisions against it. */
  inspect(): SchedulerSnapshot;
  /**
   * Calls `fn` after a flag or a participant's on state changes value, or a participant goes. The stage listens, so a reading the page hands the scheduler directly
   * (an IntersectionObserver's `setFlag`) wakes a sleeping stage. Optional: a scheduler without it never wakes the stage this way. Returns the remover.
   */
  onChange?(fn: () => void): () => void;
};

/** The rules and the live inputs of a scheduler, as data. */
export type SchedulerSnapshot = {
  maxHeavy: number;
  holds: Hold[];
  admissions: Admission[];
  flags: Record<string, boolean>;
  participants: { id: string; cost: Cost; kind: "view" | "actor"; on: boolean }[];
};

/**
 * Decides each frame which participants update, hold or park.
 * Holds and admissions are data: every `when` condition must be true for a rule to apply.
 */
export function createScheduler(opts: { maxHeavy?: number; holds?: Hold[]; admissions?: Admission[] }): Scheduler {
  const maxHeavy = opts.maxHeavy ?? 1;
  const holds = opts.holds ?? [];
  const admissions = opts.admissions ?? [];
  for (const h of holds) {
    if (h.when.length === 0) throw new Error("scheduler: a hold needs at least one condition");
  }
  for (const a of admissions) {
    if (a.when.length === 0) throw new Error("scheduler: an admission needs at least one condition");
  }

  const participants = new Map<string, Participant>();
  const flags = new Map<string, boolean>();
  const on = new Map<string, boolean>();

  const holds_ = (c: Condition): boolean => {
    if ("flag" in c) return (flags.get(c.flag) ?? false) === c.is;
    const isOn = participants.has(c.participant) && (on.get(c.participant) ?? false);
    return c.state === "on" ? isOn : !isOn;
  };
  const allTrue = (when: Condition[]): boolean => when.every(holds_);
  const watchers = new Set<() => void>();
  const changed = (): void => {
    for (const fn of [...watchers]) fn();
  };

  return {
    register(p) {
      if (participants.has(p.id)) throw new Error(`scheduler: duplicate participant "${p.id}"`);
      participants.set(p.id, p);
    },
    unregister(id) {
      const had = participants.delete(id);
      on.delete(id);
      // It may have been the heavy one, or the actor a hold waits on: the views it kept from updating can go now.
      if (had) changed();
    },
    setFlag(name, v) {
      const was = flags.get(name);
      flags.set(name, v);
      if (was !== v) changed();
    },
    setOn(id, v) {
      const was = on.get(id);
      on.set(id, v);
      if (was !== v) changed();
    },
    onChange(fn) {
      watchers.add(fn);
      return () => void watchers.delete(fn);
    },
    frame({ visible, far, hidden, order }) {
      const out: Decision[] = [];
      const contenders: { index: number; p: Participant }[] = [];
      const named = (order ?? []).map((id) => participants.get(id)).filter((p): p is Participant => p !== undefined);
      const first = new Set(named);
      for (const p of [...new Set(named), ...[...participants.values()].filter((q) => !first.has(q))]) {
        const index = out.length;
        if (hidden) {
          out.push({ id: p.id, mode: "hold", reason: "hidden" });
        } else if (p.kind === "view" && far.has(p.id)) {
          out.push({ id: p.id, mode: "park", reason: "offscreen" });
        } else if (p.kind === "view" && !visible.has(p.id)) {
          out.push({ id: p.id, mode: "hold", reason: "offscreen" });
        } else if (p.kind === "actor" && !on.get(p.id)) {
          out.push({ id: p.id, mode: "hold" });
        } else if (holds.some((h) => h.hold.includes(p.id) && allTrue(h.when))) {
          out.push({ id: p.id, mode: "hold", reason: "held" });
        } else {
          out.push({ id: p.id, mode: "update" });
          if (p.cost === "heavy") contenders.push({ index, p });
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
