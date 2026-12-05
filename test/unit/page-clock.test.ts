import { describe, expect, it } from "vitest";
import { MAX_DT, STEP, createPageClock } from "../../src/clock/page-clock.ts";

describe("page clock", () => {
  it("constants", () => {
    // motion-kit v0.5.0's scroll.maxStep: its realClockGap budget passes a 50 ms cap (BUDGET_MARGIN 4).
    expect(MAX_DT).toBe(0.05);
    expect(STEP).toBeCloseTo(1 / 60, 12);
  });
  it("advance(0.016) returns 0.016", () => {
    const c = createPageClock();
    expect(c.advance(0.016)).toBe(0.016);
    expect(c.t).toBeCloseTo(0.016, 12);
  });
  it("long hidden gap is one clamped step", () => {
    const c = createPageClock();
    expect(c.advance(240)).toBe(0.05);
    expect(c.t).toBeCloseTo(0.05, 12);
  });
  it("a slow frame of 0.07 s steps 0.05: one frame never covers more than motion-kit's step", () => {
    const c = createPageClock();
    expect(c.advance(0.07)).toBe(0.05);
    expect(c.advance(0.05)).toBe(0.05);
    expect(c.t).toBeCloseTo(0.1, 12);
  });
  it("negative dt returns 0 and leaves t", () => {
    const c = createPageClock();
    c.advance(0.05);
    expect(c.advance(-1)).toBe(0);
    expect(c.t).toBeCloseTo(0.05, 12);
  });
  it("set puts t directly", () => {
    const c = createPageClock();
    c.set(12.5);
    expect(c.t).toBe(12.5);
  });
});
