import { describe, expect, it } from "vitest";
import { GOVERNOR, createGovernor } from "../../src/stage/governor.ts";

/** Feeds `n` frames of `ms` and returns the scale after the last one. */
function feed(g: ReturnType<typeof createGovernor>, n: number, ms: number, inHandoff = false): number {
  let s = g.scale;
  for (let i = 0; i < n; i++) s = g.sample(ms, inHandoff);
  return s;
}

describe("governor", () => {
  it("starts at scale 1 and keeps its constants", () => {
    expect(createGovernor().scale).toBe(1);
    expect(GOVERNOR).toMatchObject({ ema: 0.06, down: 21, up: 18.5, upAfter: 5, scales: [1, 0.84, 0.7, 0.58], maxRetries: 3 });
  });

  it("25 ms frames step the scale to 0.84, but only once 1200 ms have passed", () => {
    // The average passes 21 ms after 17 frames, yet 30 frames are only 750 ms: the 1200 ms rule holds the step until frame 48.
    const g = createGovernor();
    expect(feed(g, 30, 25)).toBe(1);
    expect(feed(g, 17, 25)).toBe(1);
    expect(g.sample(25, false)).toBe(0.84);
  });

  it("frames that settle under 21 ms never step down", () => {
    expect(feed(createGovernor(), 2000, 20)).toBe(1);
  });

  it("a step resets the average to 14 ms, so the next step needs the full 1200 ms again", () => {
    const g = createGovernor();
    feed(g, 48, 25);
    expect(g.scale).toBe(0.84);
    expect(feed(g, 47, 25)).toBe(0.84);
    expect(g.sample(25, false)).toBe(0.7);
  });

  it("stops at the last scale", () => {
    expect(feed(createGovernor(), 5000, 40)).toBe(0.58);
  });

  it("minScale stops the steps at that scale, and comes back up as before", () => {
    const g = createGovernor({ minScale: 0.84 });
    expect(feed(g, 5000, 40)).toBe(0.84);
    expect(feed(g, 2000, 10)).toBe(1);
  });

  it("minScale outside (0, 1] is refused", () => {
    for (const bad of [0, -0.5, 1.2, Number.NaN]) expect(() => createGovernor({ minScale: bad })).toThrow(/minScale/);
  });

  it("frames under 18.5 ms climb back to 1 after 6000 ms and not before", () => {
    const g = createGovernor();
    feed(g, 48, 25);
    // 15 ms frames: 6000 ms is 400 frames. The calm run is 5 s, so the 6 s elapsed rule is the one that holds.
    expect(feed(g, 399, 15)).toBe(0.84);
    expect(g.sample(15, false)).toBe(1);
  });

  it("a slow spell in the calm run restarts the 5 s count", () => {
    const g = createGovernor();
    feed(g, 48, 25);
    feed(g, 300, 15);
    // 25 ms frames lift the average over 18.5 ms for a while; the calm run starts again after it falls.
    feed(g, 10, 25);
    expect(g.scale).toBe(0.84);
    // Elapsed is past 6 s by now, so only the 5 s calm run holds the step. 330 frames of 15 ms is under 5 s of calm.
    expect(feed(g, 330, 15)).toBe(0.84);
    expect(feed(g, 200, 15)).toBe(1);
  });

  it("frames in a hand-off change nothing and count for nothing", () => {
    const g = createGovernor();
    expect(feed(g, 500, 25, true)).toBe(1);
    // They did not count toward the 1200 ms: the step still takes 48 frames outside a hand-off.
    expect(feed(g, 47, 25)).toBe(1);
    expect(g.sample(25, false)).toBe(0.84);
  });

  it("a hand-off during the calm run does not step up", () => {
    const g = createGovernor();
    feed(g, 48, 25);
    expect(feed(g, 2000, 15, true)).toBe(0.84);
  });

  it("frames over 200 ms and frames of no length are ignored", () => {
    const g = createGovernor();
    expect(feed(g, 500, 250)).toBe(1);
    expect(feed(g, 500, 0)).toBe(1);
    expect(feed(g, 47, 25)).toBe(1);
    expect(g.sample(25, false)).toBe(0.84);
  });

  it("after 3 retries from one level it stays down", () => {
    const g = createGovernor();
    for (let round = 0; round < 3; round++) {
      feed(g, 48, 25);
      expect(g.scale).toBe(0.84);
      feed(g, 400, 15);
      expect(g.scale).toBe(1);
    }
    feed(g, 48, 25);
    expect(g.scale).toBe(0.84);
    expect(feed(g, 3000, 15)).toBe(0.84);
  });
});
