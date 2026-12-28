import { describe, expect, it } from "vitest";
import { lightGrade } from "../../src/finish/light.ts";
import { blendGrade } from "../../src/stage/handoff.ts";
import { DEFAULT_GRADE, STOCK, checkStock, mergeGrade } from "../../src/finish/stock.ts";

describe("stock", () => {
  it("the default grade passes", () => {
    expect(checkStock(DEFAULT_GRADE)).toEqual([]);
    expect(DEFAULT_GRADE.tone).toBe("agx");
  });

  it("grain 0.12 lists grain", () => {
    const out = checkStock(mergeGrade(DEFAULT_GRADE, { grain: 0.12 }));
    expect(out).toHaveLength(1);
    expect(out[0]).toMatch(/^grain = 0\.12, /);
  });

  it("every band carries a src", () => {
    const bands = Object.entries(STOCK);
    // The two bands a source gives: grain and vignette.
    expect(bands.map(([k]) => k).sort()).toEqual(["grain", "vignette"]);
    for (const [, band] of bands) {
      expect(band?.src.trim().length).toBeGreaterThan(0);
      expect(band!.min).toBeLessThan(band!.max);
    }
  });

  it("merges bloom values key by key", () => {
    const g = mergeGrade(DEFAULT_GRADE, { bloom: { strength: 0 } });
    expect(g.bloom).toEqual({ ...DEFAULT_GRADE.bloom, strength: 0 });
    expect(DEFAULT_GRADE.bloom.strength).toBe(1);
  });

  it("merges light values key by key", () => {
    expect(mergeGrade(DEFAULT_GRADE, { light: { split: 0.5 } }).light).toEqual({ contrast: 1, saturation: 1, split: 0.5 });
    expect(DEFAULT_GRADE.light.split).toBe(0);
  });

  it("a hand-off blends light between its sides", () => {
    const b = mergeGrade(DEFAULT_GRADE, { light: { contrast: 1.5, saturation: 0, split: 1 } });
    expect(blendGrade(DEFAULT_GRADE, b, 0.5).light).toEqual({ contrast: 1.25, saturation: 0.5, split: 0.5 });
  });

  it("light at its defaults leaves a colour as it is", () => {
    expect(lightGrade([0.3, 0.2, 0.1], DEFAULT_GRADE.light)).toEqual([0.3, 0.2, 0.1]);
  });

  it("light contrast turns about 0.16", () => {
    const at = (v: number): number => lightGrade([v, v, v], { contrast: 1.25, saturation: 1, split: 0 })[0];
    // 0.16 is the pivot: contrast alone does not move a grey there; above goes up, below goes down.
    expect(at(0.16)).toBeCloseTo(0.16, 5);
    expect(at(0.4)).toBeGreaterThan(0.4);
    expect(at(0.08)).toBeLessThan(0.08);
  });

  it("light split sends shade to blue and light to amber", () => {
    const split = { contrast: 1, saturation: 1, split: 1 };
    const shade = lightGrade([0.02, 0.02, 0.02], split);
    expect(shade[2]).toBeGreaterThan(shade[0]);
    const lit = lightGrade([0.8, 0.8, 0.8], split);
    expect(lit[0]).toBeGreaterThan(lit[2]);
  });
});
