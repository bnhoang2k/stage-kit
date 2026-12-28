import { describe, expect, it, vi } from "vitest";
import { DROP_FACTOR, createSampler, limitsFor, maxScrollStep, summarize } from "../../src/probe/sampler.ts";
import { deviceFromUserAgent, resultStem, slug, variantTag } from "../../src/probe/server.ts";

describe("maxScrollStep", () => {
  it("is the largest scroll change between two frames, either way", () => {
    expect(maxScrollStep([0, 10, 25, 25, 140, 120, 60])).toBe(115);
    expect(maxScrollStep([500, 380, 380])).toBe(120);
  });

  it("is 0 with fewer than two positions", () => {
    expect(maxScrollStep([])).toBe(0);
    expect(maxScrollStep([300])).toBe(0);
  });

  it("goes into the result from the positions passed", () => {
    expect(summarize([16, 16], {}, [0, 40, 100]).maxScrollStep).toBe(60);
    expect(summarize([16, 16]).maxScrollStep).toBe(0);
  });
});

describe("summarize", () => {
  it("median not mean: drops count against the median", () => {
    const intervals = [...Array<number>(40).fill(10), ...Array<number>(20).fill(20)];
    const r = summarize(intervals);
    expect(r.p50).toBe(10);
    // Against the mean (13.3 ms) the 20 ms frames are not over 1.5x, so the share would be 0.
    expect(r.dropShare).toBeCloseTo(1 / 3, 10);
    expect(r.frames).toBe(60);
  });

  it("an empty list returns frames 0", () => {
    const r = summarize([]);
    expect(r).toMatchObject({ frames: 0, p50: 0, p95: 0, dropShare: 0, longTasks: 0 });
  });

  it("a frame at exactly 1.5x the median is not dropped", () => {
    expect(DROP_FACTOR).toBe(1.5);
    expect(summarize([10, 10, 10, 15]).dropShare).toBe(0);
    expect(summarize([10, 10, 10, 15.5]).dropShare).toBe(0.25);
  });

  it("reads p95 at index floor(n * 0.95) of the sorted intervals", () => {
    const r = summarize(Array.from({ length: 100 }, (_, i) => i + 1));
    expect(r.p50).toBe(51);
    expect(r.p95).toBe(96);
  });

  it("copies the context and defaults the rest", () => {
    const r = summarize([10], { longTasks: 2, renderer: "gpu", dpr: 3, scale: 1, device: "d", page: "p", at: "t" });
    expect(r).toMatchObject({ longTasks: 2, renderer: "gpu", dpr: 3, scale: 1, device: "d", page: "p", at: "t" });
  });
});

describe("frameMs", () => {
  it("is every interval of the run, one per frame, to 0.1 ms", () => {
    let tick: (now: number) => void = () => undefined;
    vi.stubGlobal("window", { scrollY: 0, innerHeight: 1 });
    vi.stubGlobal("document", { documentElement: { clientHeight: 1 } });
    vi.stubGlobal("requestAnimationFrame", (fn: (now: number) => void) => ((tick = fn), 1));
    try {
      const s = createSampler(() => ({ dpr: 1, scale: 1 }));
      s.start();
      for (const now of [100, 108.333333, 125.04, 1125.04]) tick(now);
      expect(s.frameMs()).toEqual([8.3, 16.7, 1000]);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("mark", () => {
  it("leaves the frames after it out of every number", () => {
    let tick: (now: number) => void = () => undefined;
    vi.stubGlobal("window", { scrollY: 0, innerHeight: 1 });
    vi.stubGlobal("document", { documentElement: { clientHeight: 1 }, createElement: () => ({ getContext: () => null }) });
    vi.stubGlobal("location", { pathname: "/p.html" });
    vi.stubGlobal("requestAnimationFrame", (fn: (now: number) => void) => ((tick = fn), 1));
    vi.stubGlobal("cancelAnimationFrame", () => undefined);
    try {
      const s = createSampler(() => ({ dpr: 1, scale: 1 }));
      s.start();
      for (const now of [100, 116, 132]) tick(now);
      const mark = s.mark();
      for (const now of [150, 450]) tick(now);
      const r = s.stop(mark);
      expect(r).toMatchObject({ frames: 2, p95: 16, longTasks: 0 });
      expect(s.frameMs()).toEqual([16, 16]);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("limitsFor", () => {
  it("always names the two limits, and the long-task limit for the fallback", () => {
    expect(limitsFor("observer")).toEqual(["frame intervals, not GPU time", "one device"]);
    expect(limitsFor("frame-gap")).toHaveLength(3);
    // A play run also says what its frame times leave out.
    expect(limitsFor("observer", true)).toHaveLength(3);
  });
});

describe("device names", () => {
  it("reads iphone, ipad, android, mac and other from a User-Agent", () => {
    expect(deviceFromUserAgent("Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15")).toBe("iphone18");
    expect(deviceFromUserAgent("Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X)")).toBe("ipad17");
    expect(deviceFromUserAgent("Mozilla/5.0 (Linux; Android 14; Pixel 8)")).toBe("android14");
    expect(deviceFromUserAgent("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)")).toBe("mac10");
    expect(deviceFromUserAgent("curl/8")).toBe("other");
  });

  it("makes a file-safe slug", () => {
    expect(slug("Test  iPhone 15!")).toBe("test-iphone-15");
  });
});

// A sitting that measures one page under several switches files each variant under its own name.
describe("variant file names", () => {
  it("adds the variant after the page, so two variants of one page never share a name", () => {
    expect(resultStem("2026-12-01", "phone", "page-a")).toBe("2026-12-01-phone-page-a");
    expect(resultStem("2026-12-01", "phone", "page-a", "control")).toBe("2026-12-01-phone-page-a.control");
    expect(resultStem("2026-12-01", "phone", "page-a", "nofinish")).not.toBe(resultStem("2026-12-01", "phone", "page-a", "control"));
    expect(resultStem("2026-12-01", "phone", "page-a", "nofinish+pr1")).toBe("2026-12-01-phone-page-a.nofinish+pr1");
  });

  it("slugs each part of a variant and drops empty ones", () => {
    expect(variantTag("No Finish+../pr1++")).toBe("no-finish+pr1");
    expect(variantTag("")).toBe("");
  });
});
