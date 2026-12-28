import { describe, expect, it } from "vitest";
import { bloomThreshold, gradeAt, lensAt, lensLevel, lensShot, lookGrade } from "../../bars/02-letter/scene/lensplan.ts";
import { REAL_DESK } from "../../bars/02-letter/scene/look.ts";
import { lightGrade } from "../../src/finish/light.ts";

// What bar 02 gives stage-kit's lens and grade over the take (lensplan.ts). The pictures themselves are compared by eye and by frame.

describe("bloomThreshold", () => {
  it("is the light level that exposure and contrast together bring to 1", () => {
    for (const [e, c] of [[1, 1], [1, 1.25], [2.3, 1.1], [1.12, 1.16]] as const) {
      const x = bloomThreshold(e, c);
      expect(lightGrade([x * e, x * e, x * e], { contrast: c, saturation: 1, split: 0 })[0], `exposure ${e}, contrast ${c}`).toBeCloseTo(1, 4);
    }
  });

  it("follows the contrast's own limit: it brightens by 1.5 at most", () => {
    const x = bloomThreshold(1, 2);
    expect(lightGrade([x, x, x], { contrast: 2, saturation: 1, split: 0 })[0]).toBeCloseTo(1, 4);
  });
});

describe("lookGrade", () => {
  it("off the desks and the coast it changes nothing, and names every value it ever sets", () => {
    expect(lookGrade(20)).toEqual({ exposure: 1, contrast: 1, saturation: 1, lift: 0, gain: 1, light: { contrast: 1, saturation: 1, split: 0 }, bloom: { threshold: 1 } });
  });

  it("holds the desk's display grade at the take's start, with no change to the light", () => {
    const g = lookGrade(0);
    expect(g).toMatchObject({ exposure: 1, light: { contrast: 1, saturation: 1, split: 0 }, bloom: { threshold: 1 } });
    for (const k of ["contrast", "saturation", "lift", "gain"] as const) expect(g[k], k).toBeCloseTo(REAL_DESK.grade[k], 10);
  });

  it("carries the coast's light at its key, with the bloom threshold that goes with it", () => {
    const [exposure, contrast, saturation, split] = gradeAt(34.6);
    expect([exposure, contrast, saturation, split]).toEqual([1.3, 1.15, 1.08, 0.9]);
    expect(lookGrade(34.6)).toMatchObject({ exposure, light: { contrast, saturation, split }, bloom: { threshold: bloomThreshold(exposure, contrast) } });
    // The number itself: the line above follows the formula wherever it goes.
    expect(lookGrade(34.6).bloom?.threshold).toBeCloseTo(0.6057, 4);
  });
});

describe("the lens's level", () => {
  it("follows the stage's slow signal when nothing fixes it", () => {
    expect(lensShot(30, false).light).toBe(false);
    expect(lensShot(30, true).light).toBe(true);
    const l = lensAt(30);
    expect(lensShot(30, false)).toMatchObject({ aperture: l.aperture, offset: l.focus, shutter: l.shutter, contact: { reach: l.contact } });
  });

  it("holds at full or light whatever the stage says, and off turns every effect off", () => {
    expect(lensShot(30, true, "full").light).toBe(false);
    expect(lensShot(30, false, "light").light).toBe(true);
    expect(lensShot(30, true, "off")).toEqual({ aperture: 0, shutter: 0, halation: 0, edges: 0 });
  });

  it("reads ?lens= under ?stage-test only", () => {
    const at = (s: string) => lensLevel(new URLSearchParams(s));
    for (const v of ["full", "light", "off"] as const) expect(at("stage-test&lens=" + v)).toBe(v);
    expect(at("lens=off")).toBeUndefined();
    expect(at("stage-test")).toBeUndefined();
    expect(at("stage-test&lens=other")).toBeUndefined();
  });
});
