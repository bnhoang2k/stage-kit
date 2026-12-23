import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { checkGrainDepth, grainDepthFactor, gridFor, makeTarget, pixelRatioFor, sceneRatioFor, viewFormat } from "../../src/stage/targets.ts";

describe("pixelRatioFor", () => {
  // the device's own ratio, no cap at 2
  it("draws at the device's own ratio", () => {
    expect(pixelRatioFor(402, 874, 3)).toBe(3);
    expect(pixelRatioFor(440, 956, 3)).toBe(3);
    expect(pixelRatioFor(800, 500, 3)).toBe(3);
    expect(pixelRatioFor(800, 600, 1.5)).toBe(1.5);
  });
  it("draws a large window at the device's own ratio: no cap on the pixel count", () => {
    // 1920 x 1200 CSS px at ratio 2 is 9.2 M pixels, and a 5K screen (2560 x 1440 at ratio 2) is 14.7 M: both draw at 2
    expect(pixelRatioFor(1920, 1200, 2)).toBe(2);
    expect(pixelRatioFor(1920, 963, 2)).toBe(2);
    expect(pixelRatioFor(2560, 1440, 2)).toBe(2);
    expect(pixelRatioFor(3840, 2160, 1)).toBe(1);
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
    // a canvas that fits the GPU's side keeps the device's ratio, whatever its pixel count
    expect(pixelRatioFor(1920, 1200, 2, gpu(1200 + 480))).toBe(2);
  });
});

describe("sceneRatioFor", () => {
  // Scenes that declare maxRatio 2: their side target is
  // min(2, the device's ratio), never the stage's (the GPU's largest side may hold that lower), and their view target stays at the stage's ratio
  it("gives a scene that declares maxRatio 2 a ratio of 2 on a dpr-3 phone", () => {
    expect(sceneRatioFor(3, 3, 2)).toBe(2);
  });
  it("caps at the device's ratio, not the stage's: a dpr-2 desktop whose GPU side holds the stage at 1.41 still gets 2", () => {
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

describe("makeTarget depthTexture", () => {
  const float = { float: true, samples: 4, maxSize: 16384 };
  const eight = { float: false, samples: 0, maxSize: 16384 };
  it("leaves a target without it as before: a depth renderbuffer, stencil resolved", () => {
    const t = makeTarget(64, 32, float);
    expect(t.depthTexture).toBeNull();
    expect(t.resolveStencilBuffer).toBe(true);
    expect(t.depthBuffer && t.stencilBuffer).toBe(true);
  });
  it("gives an opted-in view a readable DEPTH24_STENCIL8 texture its size, and resolves depth only when multisampled", () => {
    const t = makeTarget(64, 32, float, { depthTexture: true });
    expect(t.depthTexture?.isDepthTexture).toBe(true);
    expect(t.depthTexture?.format).toBe(THREE.DepthStencilFormat);
    expect(t.depthTexture?.type).toBe(THREE.UnsignedInt248Type);
    expect([t.depthTexture?.image.width, t.depthTexture?.image.height]).toEqual([64, 32]);
    expect(t.resolveStencilBuffer).toBe(false);
    const single = makeTarget(64, 32, eight, { depthTexture: true });
    expect(single.depthTexture?.isDepthTexture).toBe(true);
    expect(single.resolveStencilBuffer).toBe(true);
  });
  it("gives a target with no depth no depth texture (a resample view on a float stage)", () => {
    const f = viewFormat(float, true);
    expect(makeTarget(64, 32, f.caps, { depth: f.depth, depthTexture: true }).depthTexture).toBeNull();
  });
});

describe("grain by depth", () => {
  // the study room's numbers: full grain inside 25 m, a quarter beyond 30 m; camera near 0.05 m, far 27000 m
  const g = { from: 25, to: 30, amount: 0.25 };
  const near = 0.05;
  const far = 27000;
  /** The depth buffer's value at `m` metres (the inverse of the pass's conversion). */
  const zAt = (m: number): number => (far * (m - near)) / (m * (far - near));
  const nine = (m: number): number[] => Array.from({ length: 9 }, () => zAt(m));
  it("keeps full grain inside `from` and `amount` beyond `to`", () => {
    expect(grainDepthFactor(nine(2), near, far, g)).toBeCloseTo(1, 9);
    expect(grainDepthFactor(nine(24.9), near, far, g)).toBeCloseTo(1, 9);
    expect(grainDepthFactor(nine(30), near, far, g)).toBeCloseTo(0.25, 6);
    expect(grainDepthFactor(nine(5000), near, far, g)).toBeCloseTo(0.25, 9);
  });
  it("fades smoothly between, halfway at the middle", () => {
    expect(grainDepthFactor(nine(27.5), near, far, g)).toBeCloseTo(0.625, 6);
    const a = grainDepthFactor(nine(26), near, far, g);
    const b = grainDepthFactor(nine(29), near, far, g);
    expect(a).toBeLessThan(1);
    expect(b).toBeGreaterThan(0.25);
    expect(a).toBeGreaterThan(b);
  });
  it("averages the nine classes, never the depths: one near sample over the far valley moves the grain by a ninth", () => {
    const edge = [zAt(1.2), ...Array.from({ length: 8 }, () => zAt(2000))];
    expect(grainDepthFactor(edge, near, far, g)).toBeCloseTo(0.25 + 0.75 / 9, 6);
    // averaging the raw depths first would class this pixel near (a depth buffer's values crowd near 1), a hard halo
    const avgZ = edge.reduce((s, z) => s + z, 0) / 9;
    expect(grainDepthFactor(Array.from({ length: 9 }, () => avgZ), near, far, g)).not.toBeCloseTo(0.25 + 0.75 / 9, 2);
  });
  it("refuses distances out of order and an amount outside 0 to 1", () => {
    expect(checkGrainDepth(g, "room")).toBe(g);
    expect(() => checkGrainDepth({ from: 30, to: 25, amount: 0.25 }, "room")).toThrow(/grainDepth/);
    expect(() => checkGrainDepth({ from: -1, to: 25, amount: 0.25 }, "room")).toThrow(/grainDepth/);
    expect(() => checkGrainDepth({ from: 25, to: 30, amount: 1.5 }, "room")).toThrow(/grainDepth/);
    expect(() => checkGrainDepth({ from: 25, to: Number.NaN, amount: 0.25 }, "room")).toThrow(/grainDepth/);
  });
});

describe("gridFor", () => {
  const caps = { maxSize: 16384 } as Parameters<typeof gridFor>[5];
  it("every size is whole pixels that agree: css x ratio is the canvas, frame is the canvas at the scale, the margin starts on a pixel", () => {
    for (const pr of [1, 1.1, 1.25, 1.435, 1.5, 2, 2.625, 3])
      for (const scale of [1, 0.84, 0.7, 0.58])
        for (let w = 320; w < 2000; w += 37)
          for (const h of [541, 731, 900]) {
            const g = gridFor(w, h, 240, pr, scale, caps);
            // three.js sizes the drawing buffer as floor(css x ratio)
            expect(Math.floor(g.css.w * pr)).toBe(g.canvas.w);
            expect(Math.floor(g.css.h * pr)).toBe(g.canvas.h);
            expect(w - g.css.w).toBeLessThan(1 / pr + 1e-6);
            expect(g.css.w).toBeLessThanOrEqual(w + 1e-6);
            expect(Math.abs(g.lead * pr - Math.round(g.lead * pr))).toBeLessThan(1e-6);
            expect(g.sx * g.css.w).toBeCloseTo(g.frame.w, 6);
            if (scale === 1) expect(g.frame).toEqual(g.canvas);
          }
  });
});
