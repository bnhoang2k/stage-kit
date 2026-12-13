import { describe, expect, it } from "vitest";
import { createFrameWatch, filmStep, type FilmEvent, type FilmState } from "../../src/stage/film.ts";

const EVENTS: FilmEvent[] = [
  { kind: "warm" },
  { kind: "slow" },
  { kind: "stalled", stalled: true },
  { kind: "stalled", stalled: false },
  { kind: "ended" },
];

describe("filmStep", () => {
  it("video + warm goes live", () => {
    expect(filmStep("video", { kind: "warm" })).toBe("live");
  });

  it("stall events alone never move the machine", () => {
    // The machine keeps no memory of a stall: the caller holds `warm` while the video is stalled and sends it when the stall ends.
    let s: FilmState = "video";
    s = filmStep(s, { kind: "stalled", stalled: true });
    expect(s).toBe("video");
    s = filmStep(s, { kind: "stalled", stalled: false });
    expect(s).toBe("video");
    expect(filmStep(s, { kind: "warm" })).toBe("live");
  });

  it("live + slow hands back to the video for good", () => {
    expect(filmStep("live", { kind: "slow" })).toBe("video-final");
  });

  it("video-final + warm stays video-final (no flip-flop)", () => {
    expect(filmStep("video-final", { kind: "warm" })).toBe("video-final");
  });

  it("video + ended is video-final", () => {
    expect(filmStep("video", { kind: "ended" })).toBe("video-final");
  });

  it("video + slow is video-final: a machine that falls behind stays on the video", () => {
    expect(filmStep("video", { kind: "slow" })).toBe("video-final");
  });

  it("live ignores the video's own events", () => {
    expect(filmStep("live", { kind: "ended" })).toBe("live");
    expect(filmStep("live", { kind: "warm" })).toBe("live");
    expect(filmStep("live", { kind: "stalled", stalled: true })).toBe("live");
  });

  it("off stays off and video-final stays video-final for every event", () => {
    for (const e of EVENTS) {
      expect(filmStep("off", e)).toBe("off");
      expect(filmStep("video-final", e)).toBe("video-final");
    }
  });

  it("live and video trade places at most twice in any run of events", () => {
    // Every event sequence up to length 6 from "video": count changes between {video, video-final} and {live}.
    const walk = (s: FilmState, swaps: number, depth: number): void => {
      expect(swaps).toBeLessThanOrEqual(2);
      if (depth === 0) return;
      for (const e of EVENTS) {
        const next = filmStep(s, e);
        const swapped = (s === "live") !== (next === "live");
        walk(next, swaps + (swapped ? 1 : 0), depth - 1);
      }
    };
    walk("video", 0, 6);
  });
});

describe("createFrameWatch", () => {
  it("returns false for 60 frames of 16 ms", () => {
    const w = createFrameWatch();
    for (let i = 0; i < 60; i++) expect(w.sample(16)).toBe(false);
  });

  it("30 ms frames: false before 1.2 s of over-threshold time, true by 1.26 s of frame time", () => {
    // The average is seeded at 21 ms, so counting starts at the second frame: it fires on frame 41 (1230 ms of frames).
    const w = createFrameWatch();
    let t = 0;
    let firstTrue = -1;
    for (let i = 0; i < 80 && firstTrue < 0; i++) {
      t += 30;
      if (w.sample(30)) firstTrue = t;
    }
    expect(firstTrue).toBeGreaterThan(1170);
    expect(firstTrue).toBeLessThanOrEqual(1260);
  });

  it("a first frame of 150 ms followed by 20 ms frames never fires", () => {
    const w = createFrameWatch();
    expect(w.sample(150)).toBe(false);
    for (let i = 0; i < 300; i++) expect(w.sample(20)).toBe(false);
  });

  it("returns true at once for one 250 ms frame", () => {
    const w = createFrameWatch();
    expect(w.sample(16)).toBe(false);
    expect(w.sample(250)).toBe(true);
  });

  it("frames of 0 ms or less change nothing", () => {
    const w = createFrameWatch();
    for (let i = 0; i < 39; i++) w.sample(30);
    expect(w.sample(0)).toBe(false);
    expect(w.sample(-5)).toBe(false);
    expect(w.sample(Number.NaN)).toBe(false);
    expect(w.sample(30)).toBe(false); // the 40th real frame: counting began at frame 2, so 1170 ms are over
    expect(w.sample(30)).toBe(true); // the 41st: 1200 ms over
  });

  it("the over-threshold timer restarts when the average dips back under 21 ms", () => {
    const w = createFrameWatch();
    for (let i = 0; i < 30; i++) expect(w.sample(30)).toBe(false); // 900 ms over
    for (let i = 0; i < 20; i++) w.sample(8); // average falls under 21: timer resets
    // Another 900 ms over is still not 1.2 s: false. Without a reset the total would pass 1.2 s.
    for (let i = 0; i < 30; i++) expect(w.sample(30)).toBe(false);
  });
});
