import { describe, expect, it } from "vitest";
import { REVERSE_SCALE, SPEED_UP, createRunCore } from "../../src/stage/handoff.ts";

const DUR = 2;
const DT = 1 / 60;

/** Steps the core until it ends or `limit` seconds pass. Returns the seconds taken. */
function runOut(core: ReturnType<typeof createRunCore>, limit = 60): number {
  let t = 0;
  while (core.active && t < limit) {
    core.step(DT);
    t += DT;
  }
  return t;
}

describe("hand-off run", () => {
  it("uses the constants measured from a reference slide deck", () => {
    expect(SPEED_UP).toBe(3.5);
    expect(REVERSE_SCALE).toBe(0.55);
  });

  it("a forward run takes dur seconds", () => {
    const core = createRunCore(DUR, () => {});
    expect(core.p).toBe(0);
    const t = runOut(core);
    expect(t).toBeGreaterThan(DUR - 2 * DT);
    expect(t).toBeLessThan(DUR + 2 * DT);
    expect(core.p).toBe(1);
  });

  it("press() twice during a run leaves queued at 1 and speed at 3.5", () => {
    const core = createRunCore(DUR, () => {});
    core.step(DT);
    core.press();
    core.press();
    expect(core.queued).toBe(1);
    expect(core.speed).toBe(3.5);
  });

  it("tap spam queues one step", () => {
    let delivered = 0;
    const core = createRunCore(DUR, () => delivered++);
    core.step(DT);
    for (let i = 0; i < 20; i++) core.press();
    expect(core.queued).toBe(1);
    runOut(core);
    // The run ends sooner than it would unhurried, and the 20 presses became one step.
    expect(delivered).toBe(1);
    expect(core.queued).toBe(0);
  });

  it("a hurried run ends 3.5 times sooner", () => {
    const core = createRunCore(DUR, () => {});
    core.press();
    const t = runOut(core);
    expect(t).toBeLessThan(DUR / SPEED_UP + 2 * DT);
    expect(t).toBeGreaterThan(DUR / SPEED_UP - 2 * DT);
  });

  it("a press while idle steps at once and queues nothing", () => {
    let delivered = 0;
    const core = createRunCore(DUR, () => delivered++);
    runOut(core);
    core.press();
    expect(delivered).toBe(1);
    expect(core.queued).toBe(0);
  });

  it("back() lasts 0.55 of dur", () => {
    const core = createRunCore(DUR, () => {});
    runOut(core);
    core.back();
    expect(core.p).toBe(1);
    const t = runOut(core);
    expect(t).toBeGreaterThan(DUR * REVERSE_SCALE - 2 * DT);
    expect(t).toBeLessThan(DUR * REVERSE_SCALE + 2 * DT);
    expect(core.p).toBe(0);
  });

  it("reverse-mirror: a reverse run at 0.3 of its length shows the forward frame at 0.7", () => {
    const fwd = createRunCore(DUR, () => {});
    fwd.pin(0.7, 1);
    const rev = createRunCore(DUR, () => {});
    rev.pin(0.3, -1);
    expect(rev.p).toBeCloseTo(fwd.p, 12);
    expect(rev.p).toBeCloseTo(0.7, 12);
  });

  it("back() during a run turns it round from where it is, at 3.5 times, and drops the queued step", () => {
    let delivered = 0;
    const core = createRunCore(DUR, () => delivered++);
    for (let i = 0; i < 30; i++) core.step(DT);
    const at = core.p;
    core.press();
    core.back();
    expect(core.queued).toBe(0);
    expect(core.speed).toBe(SPEED_UP);
    expect(core.p).toBeCloseTo(at, 12);
    core.step(DT);
    expect(core.p).toBeLessThan(at);
    runOut(core);
    expect(core.p).toBe(0);
    expect(delivered).toBe(0);
  });

  it("press, back, press ends forward at p = 1 and queues nothing for the reverse", () => {
    let delivered = 0;
    const core = createRunCore(DUR, () => delivered++);
    for (let i = 0; i < 30; i++) core.step(DT);
    core.press();
    core.back();
    const turn = core.p;
    core.step(DT);
    expect(core.dir).toBe(-1);
    core.press();
    // The press turned the run forward again from the same p, at 3.5 times, with nothing queued.
    expect(core.dir).toBe(1);
    expect(core.queued).toBe(0);
    expect(core.speed).toBe(SPEED_UP);
    expect(core.p).toBeLessThan(turn);
    runOut(core);
    expect(core.p).toBe(1);
    // The earlier press was withdrawn by back(); the run itself was the step, so no advance reaches the beat clock.
    expect(delivered).toBe(0);
  });

  it("back() during a reverse run only speeds it up", () => {
    const core = createRunCore(DUR, () => {});
    runOut(core);
    core.back();
    core.step(DT);
    core.back();
    expect(core.dir).toBe(-1);
    expect(core.speed).toBe(SPEED_UP);
  });

  it("p moves by dt, never by wall time: one big step equals many small ones", () => {
    const a = createRunCore(DUR, () => {});
    const b = createRunCore(DUR, () => {});
    for (let i = 0; i < 30; i++) a.step(DT);
    b.step(30 * DT);
    expect(b.p).toBeCloseTo(a.p, 9);
  });
});
