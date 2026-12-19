import { describe, expect, it } from "vitest";
import { MOVE_GOVERNOR, createMoveGovernor } from "../../src/stage/move-governor.ts";

/** One move: `begin`, the frames given (ms), `end`. Returns the scale each frame left. */
function move(g: ReturnType<typeof createMoveGovernor>, frames: number[]): number[] {
  g.begin();
  const out = frames.map((ms) => g.sample(ms));
  g.end();
  return out;
}
const beats = (n: number, ms = 16.7): number[] => Array.from({ length: n }, () => ms);

describe("move governor", () => {
  it("starts at scale 1 and keeps its constants", () => {
    expect(createMoveGovernor({ minScale: 0.5 }).scale).toBe(1);
    expect(MOVE_GOVERNOR).toMatchObject({ slow: 20, slowRun: 2, scales: [1, 0.84, 0.7, 0.58, 0.5], upAfter: 1, upAfterMax: 16 });
  });

  it("two missed frames in a row step down one level; one missed frame alone does not", () => {
    const g = createMoveGovernor({ minScale: 0.5 });
    expect(move(g, [33, 16.7, 33, 16.7])).toEqual([1, 1, 1, 1]);
    const g2 = createMoveGovernor({ minScale: 0.5 });
    expect(move(g2, [33, 33])).toEqual([1, 0.84]);
  });

  it("keeps stepping down inside one move while frames still miss, and stops at minScale", () => {
    const g = createMoveGovernor({ minScale: 0.5 });
    expect(move(g, beats(12, 40)).at(-1)).toBe(0.5);
    const g2 = createMoveGovernor({ minScale: 0.7 });
    expect(move(g2, beats(12, 40)).at(-1)).toBe(0.7);
  });

  it("a minScale between two levels is the last level", () => {
    const g = createMoveGovernor({ minScale: 0.6 });
    expect(move(g, beats(12, 40)).at(-1)).toBe(0.6);
  });

  it("remembers its level from one move to the next", () => {
    const g = createMoveGovernor({ minScale: 0.5 });
    move(g, [33, 33, 33, 33]);
    expect(g.scale).toBe(0.7);
    // The next move starts at 0.7 (it missed frames, so it does not step up).
    expect(g.begin()).toBe(0.7);
  });

  it("steps up one level between moves after a move with no missed frame", () => {
    const g = createMoveGovernor({ minScale: 0.5 });
    move(g, [33, 33]);
    move(g, beats(30));
    expect(g.begin()).toBe(1);
  });

  it("a step up that misses again waits for twice as many clean moves next time", () => {
    const g = createMoveGovernor({ minScale: 0.5 });
    move(g, [33, 33]); // 0.84
    move(g, beats(30)); // clean
    move(g, [33, 33]); // began at 1 (a step up), missed: back to 0.84, and the wait doubles to 2
    move(g, beats(30)); // one clean move: not enough
    expect(g.begin()).toBe(0.84);
    g.end(); // that move was clean too: two in a row
    expect(g.begin()).toBe(1);
  });

  it("ignores frames over 250 ms (a wake from sleep, a hidden tab) and frames outside a move", () => {
    const g = createMoveGovernor({ minScale: 0.5 });
    expect(g.sample(40)).toBe(1);
    expect(g.sample(40)).toBe(1);
    expect(move(g, [400, 400, 400])).toEqual([1, 1, 1]);
  });

  it("minScale outside (0, 1] is refused", () => {
    for (const bad of [0, -0.5, 1.2, Number.NaN]) expect(() => createMoveGovernor({ minScale: bad })).toThrow(/minScale/);
  });
});
