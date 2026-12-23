import { describe, expect, it } from "vitest";
import type { BeatClock } from "../../src/clock/beat-clock.ts";
import type { CueSheet } from "../../src/types.ts";
import { WARM_PROBES, clockAt, gapFromWindow, isFar, isNear, warm } from "../../src/stage/warm.ts";
import type { WarmView } from "../../src/stage/warm.ts";

const cue = (id: string, dur: number) => ({ id, role: "lead" as const, start: 0, dur, ease: "linear" as const, src: "test", motion: "m", rel: "none" });
const sheet: CueSheet = {
  scene: "w",
  beats: [
    { id: "a", drive: "time", cues: [cue("a", 2)] },
    { id: "b", drive: "input", cues: [cue("b", 1)] },
    { id: "c", drive: "scroll", cues: [cue("c", 1)] },
  ],
};

describe("distance from the window", () => {
  const H = 800;
  const box = (y: number, h = 100) => ({ x: 0, y, w: 100, h });
  it("is 0 for a box that meets the window", () => {
    expect(gapFromWindow(box(700), H)).toBe(0);
    expect(gapFromWindow(box(-50), H)).toBe(0);
  });
  it("counts from the bottom edge for a box below and from the top edge for a box above", () => {
    expect(gapFromWindow(box(2000), H)).toBe(1200);
    expect(gapFromWindow(box(-1000, 100), H)).toBe(900);
  });
  it("parks only when the gap is more than two screens, and warms when it is under one", () => {
    expect(isFar(box(H + 2 * H), H)).toBe(false);
    expect(isFar(box(H + 2 * H + 1), H)).toBe(true);
    expect(isFar(box(-100 - 2 * H - 1), H)).toBe(true);
    expect(isNear(box(H + H - 1), H)).toBe(true);
    expect(isNear(box(H + H), H)).toBe(false);
    expect(isNear(box(100), H)).toBe(true);
  });
  it("measures from the drawn band (the window plus the margin above and below), with the same screen counts", () => {
    const M = 600; // a test value: the riding canvas's margin
    expect(gapFromWindow(box(H + M - 10), H, M)).toBe(0);
    expect(gapFromWindow(box(2000), H, M)).toBe(2000 - H - M);
    expect(gapFromWindow(box(-1000, 100), H, M)).toBe(1000 - 100 - M);
    expect(isNear(box(H + M + H - 1), H, M)).toBe(true);
    expect(isNear(box(H + M + H), H, M)).toBe(false);
    expect(isFar(box(H + M + 2 * H), H, M)).toBe(false);
    expect(isFar(box(H + M + 2 * H + 1), H, M)).toBe(true);
    expect(isFar(box(-100 - M - 2 * H - 1), H, M)).toBe(true);
  });
});

describe("clockAt", () => {
  it("puts a time beat at its start and its middle", () => {
    const start = clockAt(sheet, 0, 0);
    expect(start.beat).toBe(0);
    // One step of 1e-4 s into a 2 s beat.
    expect(start.p[0]).toBeCloseTo(0.00005, 8);
    expect(clockAt(sheet, 0, 0.5).p[0]).toBeGreaterThanOrEqual(0.5);
    expect(clockAt(sheet, 0, 0.5).p[0]).toBeLessThan(0.51);
  });
  it("triggers an input beat and sets a scroll beat", () => {
    const b = clockAt(sheet, 1, 0.5);
    expect(b.beat).toBe(1);
    expect(b.p[1]).toBeGreaterThanOrEqual(0.5);
    expect(b.p[0]).toBe(1);
    expect(clockAt(sheet, 2, 0.5).p[2]).toBe(0.5);
  });
  it("places a clock at a beat of a long sheet in one step, whatever the beat's length", () => {
    const long: CueSheet = { scene: "l", beats: [{ id: "a", drive: "time", cues: [cue("a", 100000)] }, { id: "b", drive: "time", cues: [cue("b", 100000)] }] };
    const c = clockAt(long, 1, 0.5);
    expect(c.beat).toBe(1);
    expect(c.p[0]).toBe(1);
    expect(c.p[1]).toBeCloseTo(0.5, 6);
  });
});

/** A host that records what warm asked of it. */
function host(over: Partial<WarmView> = {}) {
  const log: string[] = [];
  const seen: { beat: number; p: number; shadow: unknown }[] = [];
  let frames = 0;
  const v: WarmView = {
    sheet,
    shadows: () => [],
    draw(clock: BeatClock, shadow) {
      seen.push({ beat: clock.beat, p: clock.p[clock.beat] ?? 0, shadow });
      log.push("draw");
    },
    momentDraws: () => [],
    arrivingDraws(probes) {
      return probes.map((p) => () => log.push("handoff " + p));
    },
    nextFrame() {
      frames++;
      log.push("frame");
      return Promise.resolve();
    },
    live: () => true,
    admitted: () => true,
    done: () => log.push("done"),
    ...over,
  };
  return { v, log, seen, frames: () => frames };
}

describe("warm", () => {
  it("draws each beat at its start and middle, then the hand-off at 0.2, 0.5, 0.8, waiting a frame after each", async () => {
    const h = host();
    await warm(h.v);
    expect(h.seen.map((s) => s.beat)).toEqual([0, 0, 1, 1, 2, 2]);
    expect(h.seen.map((s) => s.p >= 0.5)).toEqual([false, true, false, true, false, true]);
    expect(h.log.filter((l) => l.startsWith("handoff"))).toEqual(WARM_PROBES.map((p) => "handoff " + p));
    // One frame before the first draw, then one after each of the 6 scene draws and 3 hand-off draws.
    expect(h.frames()).toBe(1 + 6 + 3);
    expect(h.log[0]).toBe("frame");
    expect(h.log.at(-1)).toBe("done");
  });

  it("draws once per beat point and shadow type seen", async () => {
    const h = host({ shadows: () => [1, 2] });
    await warm(h.v);
    expect(h.seen).toHaveLength(12);
    expect(new Set(h.seen.map((s) => s.shadow))).toEqual(new Set([1, 2]));
  });

  it("with no shadow type seen it draws with null, the stage's own", async () => {
    const h = host();
    await warm(h.v);
    expect(new Set(h.seen.map((s) => s.shadow))).toEqual(new Set([null]));
  });

  it("stops at once when the view is no longer live, and still gives the scene its state back after the draws it made", async () => {
    let n = 0;
    const h = host({ live: () => n++ < 3 });
    await warm(h.v);
    expect(h.seen).toHaveLength(3);
    expect(h.log.at(-1)).toBe("done");
  });

  it("waits, drawing nothing, while the build is denied part-way, then draws the rest once it is admitted again (a section's play denies builds)", async () => {
    // admitted for the first 2 draws, denied for the next 5 frames, then admitted: admission denies a near view's build while a
    // section plays, and a warm-up begun before the play must not draw into it (a past regression)
    let asks = 0;
    const deniedFrames: number[] = [];
    const h = host({
      admitted: () => {
        asks++;
        const denied = asks > 2 && asks <= 7;
        if (denied) deniedFrames.push(h.seen.length);
        return !denied;
      },
    });
    await warm(h.v);
    // the 5 denied asks all saw the same 2 draws made: nothing drew while denied
    expect(deniedFrames).toEqual([2, 2, 2, 2, 2]);
    // and the warm-up still made every draw: 6 scene draws and 3 hand-off draws, one frame for each denied ask besides
    expect(h.seen).toHaveLength(6);
    expect(h.frames()).toBe(1 + 6 + 3 + 5);
    expect(h.log.at(-1)).toBe("done");
  });

  it("stops without a draw when the view goes while its build is denied", async () => {
    let frames = 0;
    const h = host({ admitted: () => false, live: () => frames < 4, nextFrame: () => (frames++, Promise.resolve()) });
    await warm(h.v);
    expect(h.seen).toHaveLength(0);
    expect(h.log).not.toContain("done");
  });

  it("calls done after no draw at all when the view was never live", async () => {
    const h = host({ live: () => false });
    await warm(h.v);
    expect(h.seen).toHaveLength(0);
    expect(h.log).not.toContain("done");
  });
});
