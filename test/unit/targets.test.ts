import { describe, expect, it } from "vitest";
import { pixelRatioFor, sceneRatioFor, viewFormat } from "../../src/stage/targets.ts";

describe("pixelRatioFor", () => {
  // the device's own ratio, no cap at 2 (a deliberate choice: phones draw at their own ratio)
  it("draws at the device's own ratio", () => {
    expect(pixelRatioFor(402, 874, 3)).toBe(3);
    expect(pixelRatioFor(440, 956, 3)).toBe(3);
    expect(pixelRatioFor(800, 500, 3)).toBe(3);
    expect(pixelRatioFor(800, 600, 1.5)).toBe(1.5);
  });
  it("keeps the window's buffer near 2560 x 1600 pixels", () => {
    // 1920 x 1200 CSS px at ratio 2 would be 9.2 M pixels; the cap is 4.096 M.
    const pr = pixelRatioFor(1920, 1200, 2);
    expect(1920 * 1200 * pr * pr).toBeCloseTo(2560 * 1600, 0);
    expect(pr).toBeLessThan(2);
  });
  it("leaves a small window alone", () => {
    expect(pixelRatioFor(1280, 720, 1)).toBe(1);
  });
  // a GPU whose largest texture, renderbuffer or viewport side is 4096
  it("holds the canvas, margin included, within the GPU's largest side", () => {
    const gpu = (canvasHeight: number) => ({ side: 4096, canvasHeight });
    // 402 x 874 at dpr 3 with a 240 px margin: the canvas is 4062 px tall, under 4096, so the ratio stays 3
    expect(pixelRatioFor(402, 874, 3, gpu(874 + 480))).toBe(3);
    // 440 x 956 at dpr 3: 1436 x 3 = 4308 px tall, so the ratio drops until the canvas is 4096 tall
    const pr = pixelRatioFor(440, 956, 3, gpu(956 + 480));
    expect(pr).toBeLessThan(3);
    expect(Math.floor(1436 * pr)).toBeLessThanOrEqual(4096);
    expect(Math.floor(1436 * pr)).toBeGreaterThanOrEqual(4095);
    expect(Math.floor(440 * pr)).toBeLessThanOrEqual(4096);
    // a wide window: the width is the longest side
    const wide = pixelRatioFor(2400, 400, 2, gpu(400 + 480));
    expect(Math.floor(2400 * wide)).toBeLessThanOrEqual(4096);
    // the window's pixel cap still applies first
    expect(pixelRatioFor(1920, 1200, 2, gpu(1200 + 480))).toBe(pixelRatioFor(1920, 1200, 2));
  });
});

describe("sceneRatioFor", () => {
  // Scenes that declare maxRatio 2: their side target is
  // min(2, the device's ratio), never the window-capped stage's, and their view target stays at the stage's ratio
  it("gives a scene that declares maxRatio 2 the old canvas's 2 on a dpr-3 phone", () => {
    expect(sceneRatioFor(3, 3, 2)).toBe(2);
  });
  it("caps at the device's ratio, not the stage's: a dpr-2 desktop whose window cap holds the stage at 1.41 still gets 2", () => {
    expect(sceneRatioFor(1.41, 2, 2)).toBe(2);
    expect(sceneRatioFor(1, 1, 2)).toBe(1);
  });
  it("leaves a scene with no maxRatio at the stage's ratio, the one its view target is sized at", () => {
    expect(sceneRatioFor(3, 3)).toBe(3);
    expect(sceneRatioFor(1.41, 2)).toBe(1.41);
    expect(sceneRatioFor(3, 3, Number.NaN)).toBe(3);
    expect(sceneRatioFor(3, 3, 0)).toBe(3);
  });
});

describe("viewFormat", () => {
  // A view that only resamples its own picture gets a cheap target
  const float = { float: true, samples: 4, maxSize: 16384 };
  const eight = { float: false, samples: 0, maxSize: 16384 };
  it("gives a resample view on a float stage an 8-bit, single-sample target with no depth", () => {
    expect(viewFormat(float, true)).toEqual({ caps: { float: false, samples: 0, maxSize: 16384 }, depth: false });
  });
  it("leaves every other view the stage's format, with depth", () => {
    expect(viewFormat(float)).toEqual({ caps: float, depth: true });
    expect(viewFormat(eight)).toEqual({ caps: eight, depth: true });
  });
  it("changes nothing on a stage without float targets: a resample scene draws straight into its target there", () => {
    expect(viewFormat(eight, true)).toEqual({ caps: eight, depth: true });
  });
});
