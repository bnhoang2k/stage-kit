import { describe, expect, it } from "vitest";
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
});
