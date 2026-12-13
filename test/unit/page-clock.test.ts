import { describe, expect, it } from "vitest";
import { MAX_DT, STEP, createPageClock } from "../../src/clock/page-clock.ts";

describe("page clock", () => {
  it("constants", () => {
    // 50 ms, inside motion-kit's one-frame gap budget for a seeked page.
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
  it("a slow frame of 0.07 s steps 0.05: one frame never covers more than the longest step", () => {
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

describe("page clock: follow", () => {
  it("follow(s) reads s at once and live steps do not move it", () => {
    const c = createPageClock();
    c.advance(0.02);
    c.follow(3.5);
    expect(c.t).toBe(3.5);
    expect(c.following).toBe(true);
    // The step is still returned (a beat clock steps by it), but t holds the followed time.
    expect(c.advance(0.016)).toBe(0.016);
    expect(c.advance(5)).toBe(MAX_DT);
    expect(c.t).toBe(3.5);
    c.follow(3.6);
    expect(c.t).toBe(3.6);
  });
  it("follow(null) lets go: t stays, then advance moves it again", () => {
    const c = createPageClock();
    c.follow(2);
    c.follow(null);
    expect(c.following).toBe(false);
    expect(c.t).toBe(2);
    c.advance(0.016);
    expect(c.t).toBeCloseTo(2.016, 12);
  });
  it("a clock that never follows is unchanged", () => {
    const c = createPageClock();
    expect(c.following).toBe(false);
    c.advance(0.016);
    expect(c.t).toBeCloseTo(0.016, 12);
  });
});
