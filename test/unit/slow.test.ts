import { describe, expect, it } from "vitest";
import { createSlowWatch } from "../../src/stage/slow.ts";

/** Each frame is its length in ms and whether a view moved in the frame before it. A move's first frame is not measured. */
const run = (f: [number, boolean][]) => {
  const w = createSlowWatch();
  return f.map(([ms, m]) => w.frame(ms, m));
};

describe("slow watch: frames are running slow", () => {
  it("says so after two missed frames in a row", () => {
    expect(run([[16, true], [25, true], [25, true]])).toEqual([false, false, true]);
  });

  it("not after misses that are not in a row", () => {
    expect(run([[16, true], [25, true], [16, true], [25, true]])).toEqual([false, false, false, false]);
  });

  it("stays on while the move goes on", () => {
    expect(run([[16, true], [25, true], [25, true], [16, true], [16, true]]).at(-1)).toBe(true);
  });

  it("goes off at rest", () => {
    expect(run([[16, true], [25, true], [25, true], [16, false]]).at(-1)).toBe(false);
  });

  it("does not count a frame over 200 ms: that is a wake, not load", () => {
    expect(run([[16, true], [900, true], [900, true]]).at(-1)).toBe(false);
  });

  it("does not measure a move's first frame", () => {
    expect(run([[25, true], [25, true]])).toEqual([false, false]);
  });
});
