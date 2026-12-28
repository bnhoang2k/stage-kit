import { afterEach, describe, expect, it, vi } from "vitest";
import { CHECKS, OPT_IN_CHECKS } from "../../src/checks/gate.ts";
import { drawAgain, SPEED_LIMIT_MS, speedVerdict } from "../../src/checks/lens-speed.ts";

afterEach(() => void vi.unstubAllGlobals());

const at = (ms: number[]): { at: string; ms: number }[] => ms.map((x, i) => ({ at: `moment ${i}`, ms: x }));

describe("lens speed", () => {
  it("passes a lens at the limit", () => {
    expect(speedVerdict(at([1, SPEED_LIMIT_MS, 2]), SPEED_LIMIT_MS)).toEqual([]);
  });

  it("fails a lens above the limit, naming the slowest moment and how many are over", () => {
    expect(speedVerdict(at([4.5, 7.264, 3, 6]), 4)).toEqual(["lens-speed: moment 1: the lens takes 7.26 ms, over the 4 ms allowed (the slowest; 3 of 4 moments are over)"]);
  });

  it("fails a time that is no number", () => {
    expect(speedVerdict(at([1, NaN, 9]), 4)).toEqual(["lens-speed: moment 1: the lens takes NaN ms, over the 4 ms allowed (the slowest; 2 of 3 moments are over)"]);
  });

  it("a draw left over past its limit seeks nothing and turns no timing on", async () => {
    // A page whose frames do not come, as a hidden one's: the frame asked for arrives only after the limit.
    const frames: (() => void)[] = [];
    const calls: string[] = [];
    const stage = {
      state: () => ({ t: 1, views: [{ id: "v", lens: [{ level: "full" }] }] }),
      seek: async () => void calls.push("seek"),
      lensTiming: (on: boolean) => (calls.push(`timing ${on}`), true),
      lensTimes: async () => [],
    };
    vi.stubGlobal("requestAnimationFrame", (f: () => void) => void frames.push(f));
    vi.stubGlobal("window", { __stage: stage, setTimeout });
    expect(await drawAgain({ view: "v", still: null, draws: 20, waitMs: 1 })).toBeNull();
    frames.shift()?.();
    await new Promise((r) => setTimeout(r, 1));
    expect(calls).toEqual(["timing false"]);
  });

  it("a seek that ends past the limit turns no timing on", async () => {
    const calls: string[] = [];
    let sought = (): void => undefined;
    const stage = {
      state: () => ({ t: 1, views: [{ id: "v", lens: [{ level: "full" }] }] }),
      seek: () => new Promise<void>((r) => (calls.push("seek"), (sought = r))),
      lensTiming: (on: boolean) => (calls.push(`timing ${on}`), true),
      lensTimes: async () => [],
    };
    vi.stubGlobal("requestAnimationFrame", (f: () => void) => queueMicrotask(f));
    vi.stubGlobal("window", { __stage: stage, setTimeout });
    expect(await drawAgain({ view: "v", still: null, draws: 20, waitMs: 1 })).toBeNull();
    sought();
    await new Promise((r) => setTimeout(r, 1));
    expect(calls).toEqual(["seek", "timing false"]);
  });

  it("runs only when asked: it is opt-in, and not one of the default checks", () => {
    expect(OPT_IN_CHECKS.map((c) => c.name)).toContain("lens-speed");
    expect(CHECKS.map((c) => c.name)).not.toContain("lens-speed");
  });
});
