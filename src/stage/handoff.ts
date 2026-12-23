import type { Box, FrameState, Grade, GradeInput, HandoffDef, HandoffRun, SceneInstance, Side, StageContext, Target } from "../types.js";
import { DEFAULT_GRADE, mergeGrade } from "../finish/stock.js";
import type * as THREE from "three";
import { drawCopy } from "./copy.js";

// advance() during a transition sets speed = 3.5.
export const SPEED_UP = 3.5;
// A reverse transition runs at dur*0.55 with p mirrored.
export const REVERSE_SCALE = 0.55;

/**
 * The clock of one hand-off run, with no GPU and no DOM. `u` is the progress through the run's own direction, 0 to 1.
 * A forward run has p = u. A reverse run has p = 1 - u, so it plays the same frames backward (mirrored).
 */
export type RunCore = {
  /** Hand-off progress: 0 is the first side, 1 the second. */
  readonly p: number;
  readonly dir: 1 | -1;
  readonly speed: number;
  readonly queued: number;
  /** False once the run has reached its end. A pinned run stays active. */
  readonly active: boolean;
  press(): void;
  back(): void;
  /** Advances by `dt` seconds of the page clock. Returns true on the step that ends the run. */
  step(dt: number): boolean;
  /** Test hook: holds the run at `u` in `dir`, or (null) lets it go on from where it is. */
  pin(u: number | null, dir?: 1 | -1): void;
  /** Puts the run back as `createRunCore` made it: forward, at p 0, running, nothing queued, not pinned. A seek uses this. */
  reset(): void;
};

const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);

/** `deliver` runs once for a queued press when the run ends, and at once for a press while idle. */
export function createRunCore(dur: number, deliver: () => void): RunCore {
  if (!(dur > 0)) throw new RangeError("a hand-off needs a dur above 0");
  let u = 0;
  let dir: 1 | -1 = 1;
  let speed = 1;
  let queued = 0;
  let active = true;
  let pinned = false;

  const p = (): number => (dir === 1 ? u : 1 - u);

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
      if (p() <= 0) return;
      dir = -1;
      u = 0;
      speed = 1;
      active = true;
    },
    step(dt) {
      if (!active || pinned || !(dt > 0)) return false;
      const len = dir === 1 ? dur : dur * REVERSE_SCALE;
      u = clamp01(u + (dt * speed) / len);
      if (u < 1) return false;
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
      if (d !== undefined) dir = d;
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

// ---- driving runs inside the stage ----

/** What a view offers a hand-off for one frame. */
export type HandoffView = { target: Target; box: Box };

/** The part of the stage a hand-off needs. The stage supplies it; this file touches no stage state itself. */
export type HandoffHost = {
  /** The view when it may run a hand-off this frame: ready, updating, with a target. Otherwise null and the run waits. */
  view(id: string): HandoffView | null;
  ctx(id: string): StageContext;
  /** One guarded span (see `guarded` in stage.ts), attributed to view `id`. */
  span<T>(id: string, phase: "create" | "update" | "render" | (() => "update" | "render"), main: Target | null, fn: () => T): T;
  /** The frame state of the view's beat clock. `grade` receives the grade calls of whoever holds this state. */
  /** `scene` is the side being stepped: `s.camera` reads its camera. Without it, the view's own scene. */
  frameState(id: string, dt: number, grade: (values: GradeInput) => void, scene?: SceneInstance): FrameState;
  /** Frees a side target the view owns. */
  free(id: string, target: Target): void;
  /** Sets the view's grade for the finishing pass. */
  setGrade(id: string, grade: Grade): void;
  /** One forward step on the view's beat clock. */
  advance(id: string): void;
  /** The view's own scene draws again from the next frame (a run was dropped). */
  redraw(id: string): void;
  /**
   * What the picture view `id` shows said of itself this frame, as the scene's own `update` answer: `same` for a still or page side, the end side's
   * answer once the run has ended, and nothing while it runs. The stage keeps it where it keeps a view's own answer, so sleep, the grain, the
   * governor and the gate read one place.
   */
  answered(id: string, answer: { same?: boolean; rest?: boolean } | null): void;
  /** The page clock, seconds. */
  now(): number;
};

/** One side's own state: its render target (scenes only), the box it was last sized to, and the grade it has set. */
/** `answer`: what the side scene's last `update` answered. */
type SideSlot = { target: Target | null; box: Box | null; grade: Grade; answer: { same?: boolean; rest?: boolean } | null };

type Entry = {
  at: string;
  from: Side;
  to: Side;
  def: HandoffDef;
  inst: ReturnType<HandoffDef["create"]> | null;
  core: RunCore;
  slots: [SideSlot, SideSlot];
  /** Test hook: when 0 or 1, the output is that side copied through, not the hand-off's own render. */
  solo: 0 | 1 | null;
};

const lerp = (a: number, b: number, p: number): number => a * (1 - p) + b * p;

/**
 * The view's grade during a run: every number lerped by p between the two sides' grades, so p = 0 is A's and p = 1 is B's exactly.
 * Known limit: `tone` is a name, not a number, so it switches at p = 0.5.
 */
export function blendGrade(a: Grade, b: Grade, p: number): Grade {
  return {
    exposure: lerp(a.exposure, b.exposure, p),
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

export type Handoffs = {
  /** Makes the view's run. A view has at most one: the old run is freed, and a side it shares with the new one keeps its target. */
  add(at: string, from: Side, to: Side, def: HandoffDef): HandoffRun;
  /** True while a run owns the view's picture. The stage then skips the view's own scene. */
  owns(at: string): boolean;
  /** The scene sides of the run of view `at`: none when it has no run. */
  scenes(at: string): SceneInstance[];
  /** Runs every run once. Call it after the per-view loop and before the composite. With `draw` false the scenes update and nothing is drawn. */
  frame(dt: number, reduced?: boolean, draw?: boolean): void;
  /** Puts every run back at its start (a seek): the clock, the side grades, and each side scene's own `reset`. A run keeps its sides and its view. */
  reset(): void;
  /** Test hook: pins the live run of the hand-off `id`, or lets it go on (null). Returns false when none has that id. */
  pin(id: string, u: number | null, reverse: boolean): boolean;
  /** Test hook: the run `id` draws side 0 (A) or 1 (B) copied through instead of its own render, or (null) its own again. Returns false when none has that id. */
  solo(id: string, side: 0 | 1 | null): boolean;
  /** Drops the run of a view that is gone. */
  drop(at: string): void;
  state(): { id: string; at: string; p: number; dir: 1 | -1; queued: number; active: boolean; dur: number }[];
  /** Where the run of view `at` stands, seconds (`p * dur`), or null when the view has none. Allocates nothing: a film reads it every live frame. */
  seconds(at: string): number | null;
  /**
   * True when every run has ended (a pinned run is active). The stage sleeps only while this holds; whether the side a finished run draws alone holds
   * still is the view's answer (`HandoffHost.answered`). The run of view `skip` is left out (a film's view while the video rests: the run is held).
   */
  quiet(skip?: string): boolean;
};

export function createHandoffs(host: HandoffHost): Handoffs {
  // One run per view. A run owns its view's picture from `add` until it is replaced or the view goes, so the view never
  // snaps back to its own scene: a finished run keeps drawing its end side alone.
  const runs = new Map<string, Entry>();

  const slotFor = (): SideSlot => ({ target: null, box: null, grade: mergeGrade(DEFAULT_GRADE, {}), answer: null });

  function freeSlot(at: string, slot: SideSlot): void {
    if (slot.target) host.free(at, slot.target);
    slot.target = null;
    slot.box = null;
  }

  function texture(side: Side, slot: SideSlot): THREE.Texture | null {
    if (side.kind === "still") return side.texture;
    if (side.kind === "scene") return slot.target?.texture ?? null;
    return null;
  }

  /** Steps one scene side: its target follows the view's, it gets its enter or exit progress, then it updates and draws. */
  function runScene(e: Entry, side: Side, slot: SideSlot, role: "exit" | "enter", p: number, v: HandoffView, dt: number, draw: boolean): void {
    if (side.kind !== "scene") return;
    const w = v.target.width;
    const h = v.target.height;
    if (!slot.target) slot.target = host.ctx(e.at).target(w, h);
    else if (slot.target.width !== w || slot.target.height !== h) slot.target.setSize(w, h);
    const target = slot.target;
    const renderer = host.ctx(e.at).renderer;
    // The side's own grade calls land in its own slot, never in the view's grade.
    const s = host.frameState(e.at, dt, (values) => {
      slot.grade = mergeGrade(slot.grade, values);
    }, side.scene);
    let phase: "update" | "render" = "update";
    host.span(e.at, () => phase, target, () => {
      // Both sides re-layout when the view's box changes, as a view's own scene does.
      if (!slot.box || slot.box.w !== v.box.w || slot.box.h !== v.box.h) side.scene.resize?.(v.box);
      slot.box = v.box;
      if (role === "exit") side.scene.exit?.(p, s);
      else side.scene.enter?.(p, s);
      slot.answer = side.scene.update(s) || null;
      if (!draw) return;
      phase = "render";
      // The target is cleared like a view's own: colour, depth and stencil.
      renderer.setClearColor(0x000000, 0);
      renderer.clear(true, true, true);
      side.scene.render(target, s);
    });
  }

  function frameOne(e: Entry, dt: number, reduced: boolean, draw: boolean): void {
    const v = host.view(e.at);
    if (!v) return;
    // Reduced motion cuts: the run steps to its end at once (p 1 forward, 0 reverse) and a queued press is delivered.
    e.core.step(reduced ? Infinity : dt);
    const p = e.core.p;
    // A running hand-off steps both sides. A finished one draws its end side alone and frees the other.
    const live: [boolean, boolean] = e.core.active ? [true, true] : p >= 1 ? [false, true] : [true, false];
    if (live[0]) runScene(e, e.from, e.slots[0], "exit", p, v, dt, draw);
    else freeSlot(e.at, e.slots[0]);
    if (live[1]) runScene(e, e.to, e.slots[1], "enter", p, v, dt, draw);
    else freeSlot(e.at, e.slots[1]);
    const end = p >= 1 ? 1 : 0;
    host.answered(e.at, e.core.active ? null : (end === 1 ? e.to : e.from).kind === "scene" ? e.slots[end].answer : { same: true });
    host.setGrade(e.at, blendGrade(e.slots[0].grade, e.slots[1].grade, p));
    // A hidden step of a seek stops here: the run's own draw is the last step's.
    if (!draw) return;
    if (!e.inst) {
      const ctx = host.ctx(e.at);
      e.inst = host.span(e.at, "create", null, () => e.def.create(ctx));
    }
    const inst = e.inst;
    inst.page?.(p, e.from, e.to);
    const A = live[0] ? texture(e.from, e.slots[0]) : null;
    const B = live[1] ? texture(e.to, e.slots[1]) : null;
    const t = host.now();
    const r = host.ctx(e.at).renderer;
    host.span(e.at, "render", v.target, () => {
      r.setClearColor(0x000000, 0);
      r.clear(true, true, true);
      if (e.solo !== null) drawCopy(r, e.solo === 0 ? A : B, v.target);
      else inst.render({ A, B, p, out: v.target, a: e.from, b: e.to, box: v.box, t });
    });
  }

  /** A run that threw is logged once and dropped. Its view falls back to its own scene. */
  function fail(e: Entry, err: unknown): void {
    console.error(`stage-kit: hand-off "${e.def.id}" failed in view "${e.at}": ${err instanceof Error ? err.message : String(err)}`);
    for (const slot of e.slots) freeSlot(e.at, slot);
    if (runs.get(e.at) === e) runs.delete(e.at);
    host.redraw(e.at);
  }

  return {
    add(at, from, to, def) {
      const deliver = (): void => {
        // A queued press becomes one forward step of the view's beat clock, when the second side is a scene.
        if (to.kind === "scene") host.advance(at);
      };
      const core = createRunCore(def.dur, deliver);
      const slots: [SideSlot, SideSlot] = [slotFor(), slotFor()];
      const old = runs.get(at);
      if (old) {
        // A side the new run shares with the old one (the same instance) keeps its target and grade; the rest are freed.
        const taken = [false, false];
        [from, to].forEach((side, i) => {
          if (side.kind !== "scene") return;
          for (const j of [0, 1] as const) {
            const o = j === 0 ? old.from : old.to;
            if (!taken[j] && o.kind === "scene" && o.scene === side.scene) {
              slots[i] = old.slots[j];
              taken[j] = true;
              return;
            }
          }
        });
        for (const j of [0, 1] as const) if (!taken[j]) freeSlot(at, old.slots[j]);
      }
      const e: Entry = { at, from, to, def, inst: null, core, slots, solo: null };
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
        } catch (err) {
          fail(e, err);
        }
      }
    },
    pin(id, u, reverse) {
      let hit = false;
      for (const e of runs.values()) {
        if (e.def.id !== id) continue;
        e.core.pin(u, reverse ? -1 : 1);
        hit = true;
      }
      return hit;
    },
    reset() {
      for (const e of runs.values()) {
        e.core.reset();
        for (const slot of e.slots) slot.grade = mergeGrade(DEFAULT_GRADE, {});
        const scenes = new Set<SceneInstance>();
        for (const side of [e.from, e.to]) if (side.kind === "scene") scenes.add(side.scene);
        for (const scene of scenes) {
          try {
            host.span(e.at, "update", null, () => scene.reset?.());
          } catch (err) {
            fail(e, err);
          }
        }
      }
    },
    solo(id, side) {
      let hit = false;
      for (const e of runs.values()) {
        if (e.def.id !== id) continue;
        e.solo = side;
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
    quiet: (skip) => [...runs.values()].every((e) => e.at === skip || !e.core.active),
    state: () => [...runs.values()].map((e) => ({ id: e.def.id, at: e.at, p: e.core.p, dir: e.core.dir, queued: e.core.queued, active: e.core.active, dur: e.def.dur })),
  };
}
