import { describe, expect, it } from "vitest";
import { createRandom, seedOf } from "../../src/stage/random.ts";

const take = (seed: number, n: number): number[] => {
  const r = createRandom(seed);
  return Array.from({ length: n }, () => r());
};

describe("createRandom", () => {
  it("gives the same first 100 values for the same seed", () => {
    expect(take(7, 100)).toEqual(take(7, 100));
  });
  it("gives different values for different seeds", () => {
    expect(take(7, 100)).not.toEqual(take(8, 100));
    expect(take(0, 100)).not.toEqual(take(1, 100));
  });
  it("stays in [0, 1)", () => {
    for (const v of take(123, 1000)) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
  it("seedOf names a view the same way every time and different names differently", () => {
    expect(seedOf("film")).toBe(seedOf("film"));
    expect(seedOf("film")).not.toBe(seedOf("desk"));
  });
});
