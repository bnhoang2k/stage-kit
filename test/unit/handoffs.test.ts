// The hand-offs of a stage with no GPU: which run counts as running, and when a finished one draws. The host below stands in for the stage.
import { describe, expect, it } from "vitest";
import { createHandoffs } from "../../src/stage/handoff.ts";
import type { HandoffHost } from "../../src/stage/handoff.ts";
import type { HandoffDef, SceneInstance, Side } from "../../src/index.ts";

const DT = 1 / 60;

/** A stage of one view, "v". `on`: the view lets its run go on. `stale`: it asks for a new picture. `shared`: another view steps the end side too. */
function bench(dur = 0.05) {
  const world = { on: true, stale: false, shared: false, same: true, draws: 0, passes: 0, answers: [] as unknown[] };
  const target = (w: number, h: number) => ({ width: w, height: h, texture: {}, setSize() {} });
  const main = target(8, 4);
  const host = {
    view: () => (world.on ? { target: main, box: { x: 0, y: 0, w: 8, h: 4 }, stale: world.stale } : null),
    ctx: () => ({ target, renderer: { setClearColor() {}, clear() {} } }),
    span: (_id: string, _phase: unknown, _main: unknown, fn: () => unknown) => fn(),
    frameState: () => ({}),
    free() {},
    setGrade() {},
    advance() {},
    redraw() {},
    draws: () => void world.draws++,
    shared: () => world.shared,
    answered: (_id: string, a: unknown) => void world.answers.push(a),
    now: () => 0,
  } as unknown as HandoffHost;
  const scene = (log: { renders: number; updates: number }): SceneInstance => ({
    update: () => (log.updates++, world.same ? { same: true } : undefined),
    render: () => void log.renders++,
    dispose() {},
  });
  const a = { renders: 0, updates: 0 };
  const b = { renders: 0, updates: 0 };
  const side = (log: typeof a): Side => ({ kind: "scene", scene: scene(log) });
  const def: HandoffDef = { id: "h", dur, create: () => ({ render: () => void world.passes++ }) };
  const handoffs = createHandoffs(host);
  const run = handoffs.add("v", side(a), side(b), def);
  const step = (n = 1, draw = true): void => {
    for (let i = 0; i < n; i++) handoffs.frame(DT, false, draw);
  };
  /** The end side's draws and the hand-off's own over `n` more frames. */
  const over = (n: number, draw = true): number[] => {
    const at = [b.renders, world.passes];
    step(n, draw);
    return [b.renders - at[0]!, world.passes - at[1]!];
  };
  return { world, a, b, handoffs, run, step, over };
}

describe("a run that waits for its view", () => {
  it("is active and not running, and takes no step; it is running from the frame its view lets it go on", () => {
    const t = bench(1);
    expect(t.handoffs.running(), "before its first frame").toBe(false);
    t.world.on = false;
    t.step(600);
    expect(t.handoffs.state()[0]).toMatchObject({ p: 0, active: true, running: false });
    expect(t.handoffs.running()).toBe(false);
    expect(t.handoffs.stepped("v")).toBe(false);
    t.world.on = true;
    t.step();
    expect(t.handoffs.running()).toBe(true);
    expect(t.handoffs.stepped("v")).toBe(true);
    expect(t.handoffs.state()[0]!.p).toBeCloseTo(DT, 12);
    // Its view leaves again in the middle of the run.
    t.world.on = false;
    t.step(600);
    expect(t.handoffs.running()).toBe(false);
    expect(t.handoffs.state()[0]!.p).toBeCloseTo(DT, 12);
  });

  it("a pinned run on a view that lets it go on is running; one that has ended is not", () => {
    const t = bench();
    t.handoffs.pin("h", 0.5, false);
    t.step(20);
    expect(t.handoffs.running()).toBe(true);
    t.handoffs.pin("h", null, false);
    t.step(20);
    expect(t.handoffs.state()[0]).toMatchObject({ p: 1, active: false, running: false });
    expect(t.handoffs.running()).toBe(false);
    expect(t.handoffs.stepped("v")).toBe(true);
  });
});

describe("a finished run", () => {
  it("draws its end alone once, then nothing while the end side answers `same`, and still asks it each frame", () => {
    const t = bench();
    t.step(2);
    expect(t.handoffs.state()[0]!.active).toBe(true);
    expect(t.over(2), "the frame that ends it draws the end side alone").toEqual([1, 1]);
    expect(t.handoffs.state()[0]!.active).toBe(false);
    const asked = t.b.updates;
    const reds = t.a.renders;
    const drew = t.world.draws;
    expect(t.over(30)).toEqual([0, 0]);
    expect(t.b.updates).toBe(asked + 30);
    expect(t.a.renders).toBe(reds);
    expect(t.world.draws).toBe(drew);
    expect(t.world.answers.at(-1)).toEqual({ same: true });
  });

  it("draws each frame while the end side moves, and when the stage asks for a new picture", () => {
    const t = bench();
    t.step(10);
    t.world.same = false;
    expect(t.over(5)).toEqual([5, 5]);
    t.world.same = true;
    expect(t.over(5)).toEqual([0, 0]);
    t.world.stale = true;
    expect(t.over(3)).toEqual([3, 3]);
  });

  it("draws after a frame that drew nothing: a seek's hidden steps moved the scene on", () => {
    const t = bench();
    t.step(10);
    expect(t.over(4, false)).toEqual([0, 0]);
    expect(t.over(3)).toEqual([1, 1]);
  });

  it("draws again when it plays back, and when a test asks for one side alone", () => {
    const t = bench();
    t.step(10);
    t.run.back();
    t.step(10);
    expect(t.handoffs.state()[0]).toMatchObject({ p: 0, active: false });
    const reds = t.a.renders;
    t.step(5);
    expect(t.a.renders, "the first side stands now").toBe(reds);
    const drew = t.world.draws;
    t.world.stale = false;
    t.handoffs.solo("h", null);
    t.step(5);
    expect(t.world.draws).toBe(drew + 1);
  });

  it("draws each frame while another view steps the same scene, whose `same` may not be about this picture", () => {
    const t = bench();
    t.step(10);
    t.world.shared = true;
    expect(t.over(5)).toEqual([5, 5]);
  });
});
