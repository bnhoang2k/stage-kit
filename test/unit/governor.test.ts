import { describe, expect, it } from "vitest";
import { GOVERNOR, createGovernor } from "../../src/stage/governor.ts";
import type { Governor } from "../../src/stage/governor.ts";

/** Feeds `n` moving frames of `ms` and returns the scale after the last one. A move's first frame is not measured, so a new move opens with one. */
function feed(g: Governor, n: number, ms: number, inHandoff = false): number {
  let s = g.scale;
  for (let i = 0; i < n; i++) s = g.frame(ms, true, inHandoff);
  return s;
}
/** A governor whose move has begun. */
function moving(opts: Parameters<typeof createGovernor>[0] = {}): Governor {
  const g = createGovernor(opts);
  g.frame(16.7, true);
  return g;
}
/** One whole move: its opening frame, the frames given (ms), and the still frame after it. Returns the scale each measured frame left. */
function move(g: Governor, frames: number[]): number[] {
  g.frame(500, true);
  const out = frames.map((ms) => g.frame(ms, true));
  g.frame(16.7, false);
  return out;
}
const beats = (n: number, ms = 16.7): number[] => Array.from({ length: n }, () => ms);

describe("governor: a still picture", () => {
  it("draws at full size, however slow its frames", () => {
    const g = createGovernor({ moveScale: 0.5 });
    for (let i = 0; i < 500; i++) expect(g.frame(40, false)).toBe(1);
  });
  it("draws at full size as soon as a slow move ends, and the next move takes up the level again", () => {
    const g = moving();
    expect(feed(g, 100, 40)).toBeLessThan(1);
    const level = g.scale;
    expect(g.frame(40, false)).toBe(1);
    expect(g.scale).toBe(1);
    expect(g.frame(40, true)).toBe(level);
  });
});

describe("governor: the average rule", () => {
  it("starts at scale 1 and keeps its constants", () => {
    expect(createGovernor().scale).toBe(1);
    expect(GOVERNOR).toMatchObject({ ema: 0.06, down: 21, up: 18.5, upAfter: 5, scales: [1, 0.84, 0.7, 0.58, 0.5], minScale: 0.58, maxRetries: 3 });
  });
  it("25 ms frames step the scale to 0.84, but only once 1200 ms have passed", () => {
    // The average passes 21 ms after 17 frames, yet 30 frames are only 750 ms: the 1200 ms rule holds the step until frame 48.
    const g = moving();
    expect(feed(g, 47, 25)).toBe(1);
    expect(feed(g, 1, 25)).toBe(0.84);
  });
  it("frames that settle under 21 ms never step down", () => {
    expect(feed(moving(), 2000, 20)).toBe(1);
  });
  it("a step resets the average to 14 ms, so the next step needs the full 1200 ms again", () => {
    const g = moving();
    feed(g, 48, 25);
    expect(feed(g, 47, 25)).toBe(0.84);
    expect(feed(g, 1, 25)).toBe(0.7);
  });
  it("stops at 0.58, or at the page's minScale; minScale 1 turns it off", () => {
    expect(feed(moving(), 5000, 40)).toBe(0.58);
    expect(feed(moving({ minScale: 0.84 }), 5000, 40)).toBe(0.84);
    expect(feed(moving({ minScale: 1 }), 5000, 40)).toBe(1);
  });
  it("inside a long move, frames under 18.5 ms climb back to 1 after 6000 ms and not before", () => {
    const g = moving();
    feed(g, 48, 25);
    // 15 ms frames: 6000 ms is 400 frames. The calm run is 5 s, so the 6 s elapsed rule is the one that holds.
    expect(feed(g, 399, 15)).toBe(0.84);
    expect(feed(g, 1, 15)).toBe(1);
  });
  it("a slow spell in the calm run restarts the 5 s count", () => {
    const g = moving();
    feed(g, 48, 25);
    feed(g, 300, 15);
    feed(g, 10, 25);
    expect(g.scale).toBe(0.84);
    expect(feed(g, 330, 15)).toBe(0.84);
    expect(feed(g, 200, 15)).toBe(1);
  });
  it("frames in a hand-off count for nothing", () => {
    const g = moving();
    expect(feed(g, 500, 25, true)).toBe(1);
    expect(feed(g, 47, 25)).toBe(1);
    expect(feed(g, 1, 25)).toBe(0.84);
    expect(feed(g, 2000, 15, true)).toBe(0.84);
  });
  it("frames over 200 ms and frames of no length are ignored", () => {
    const g = moving({ moveScale: 0.5 });
    expect(feed(g, 500, 250)).toBe(1);
    expect(feed(g, 500, 0)).toBe(1);
  });
  it("after 3 retries from one level inside a move it stays down", () => {
    const g = moving();
    for (let round = 0; round < 3; round++) {
      expect(feed(g, 48, 25)).toBe(0.84);
      expect(feed(g, 400, 15)).toBe(1);
    }
    feed(g, 48, 25);
    expect(feed(g, 3000, 15)).toBe(0.84);
  });
});

describe("governor: the missed-beat rule (moveScale)", () => {
  it("two missed frames in a row step down one level; one missed frame alone does not; off without moveScale", () => {
    expect(move(createGovernor({ moveScale: 0.5 }), [33, 16.7, 33, 16.7])).toEqual([1, 1, 1, 1]);
    expect(move(createGovernor({ moveScale: 0.5 }), [33, 33])).toEqual([1, 0.84]);
    expect(move(createGovernor(), [33, 33, 33, 33])).toEqual([1, 1, 1, 1]);
  });
  it("keeps stepping down inside one move while frames still miss, and stops at moveScale, a value between two levels included", () => {
    for (const to of [0.5, 0.7, 0.6]) expect(move(createGovernor({ minScale: 1, moveScale: to }), beats(12, 40)).at(-1)).toBe(to);
  });
  it("does not pass moveScale when the average rule may go lower", () => {
    const g = createGovernor({ minScale: 0.5, moveScale: 0.84 });
    expect(move(g, beats(12, 40)).at(-1)).toBe(0.84);
  });
  it("steps up one level between moves after a move with no missed frame", () => {
    const g = createGovernor({ moveScale: 0.5 });
    move(g, [33, 33]);
    expect(g.frame(16.7, true), "that move missed: no step up").toBe(0.84);
    g.frame(16.7, false);
    move(g, beats(30));
    expect(g.frame(16.7, true)).toBe(1);
  });
  it("a step up that misses again waits for twice as many clean moves next time", () => {
    const g = createGovernor({ moveScale: 0.5 });
    move(g, [33, 33]); // 0.84
    move(g, beats(30)); // clean
    move(g, [33, 33]); // began at 1 (a step up), missed: back to 0.84, and the wait doubles to 2
    move(g, beats(30)); // one clean move: not enough
    expect(g.frame(16.7, true)).toBe(0.84);
    g.frame(16.7, false); // that move was clean too: two in a row
    expect(g.frame(16.7, true)).toBe(1);
  });
});

it("a floor outside (0, 1] is refused", () => {
  for (const bad of [0, -0.5, 1.2, Number.NaN]) {
    expect(() => createGovernor({ minScale: bad })).toThrow(/minScale/);
    expect(() => createGovernor({ moveScale: bad })).toThrow(/moveScale/);
  }
});
