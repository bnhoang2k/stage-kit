import { describe, expect, it } from "vitest";
import { EASES, springEase, type EaseName } from "../../src/clock/ease.ts";

describe("EASES", () => {
  for (const name of Object.keys(EASES) as EaseName[]) {
    it(name + " hits 0 at 0 and 1 at 1", () => {
      expect(Math.abs(EASES[name](0))).toBeLessThan(1e-9);
      expect(Math.abs(EASES[name](1) - 1)).toBeLessThan(1e-9);
    });
  }
  it("out4 is above linear at 0.3", () => {
    expect(EASES.out4(0.3)).toBeGreaterThan(EASES.linear(0.3));
  });
  it("io3 and quintic are 0.5 at 0.5", () => {
    expect(EASES.io3(0.5)).toBeCloseTo(0.5, 12);
    expect(EASES.quintic(0.5)).toBeCloseTo(0.5, 12);
  });
  it("outBack overshoots 1", () => {
    expect(EASES.outBack(0.8)).toBeGreaterThan(1);
  });
});

describe("springEase", () => {
  it("starts at 0 and settles within 0.001 of 1", () => {
    const s = springEase(0.25, 0.05);
    expect(s.at(0)).toBe(0);
    expect(Math.abs(s.at(1) - 1)).toBeLessThan(0.001);
    expect(s.dur).toBeGreaterThan(0);
  });
  it("bounce 0.3 passes 1 before settling", () => {
    const s = springEase(0.25, 0.3);
    let max = 0;
    for (let i = 0; i <= 200; i++) max = Math.max(max, s.at(i / 200));
    expect(max).toBeGreaterThan(1);
    expect(Math.abs(s.at(1) - 1)).toBeLessThan(0.001);
  });
  it("lands on exactly 1 at its end, so a settled cue is its end state", () => {
    for (const [vd, bounce] of [[0.38, 0], [0.25, 0.05], [0.3, 0.4], [1.2, 0]] as const) {
      const s = springEase(vd, bounce);
      expect(s.at(1)).toBe(1);
      expect(s.at(2)).toBe(1);
    }
  });
  it("bounce 0 is critically damped: never above 1", () => {
    const s = springEase(0.25, 0);
    for (let i = 0; i <= 200; i++) expect(s.at(i / 200)).toBeLessThanOrEqual(1);
    expect(Math.abs(s.at(1) - 1)).toBeLessThan(0.001);
  });
});
