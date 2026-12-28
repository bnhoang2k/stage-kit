import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CUT_STAY, MAX_LOG_MOMENTS, REST_CAP, REST_FRAMES, beatEnds, logMoments, momentsOf, restFailure, restTime, scrubPlan, tripFrom } from "../../src/checks/moments.ts";
import { replayMoments } from "../../src/checks/replay.ts";
import { createBeatClock } from "../../src/clock/beat-clock.ts";
import { parseCueSheet } from "../../src/clock/cue-sheet.ts";
import { STEP } from "../../src/clock/page-clock.ts";
import type { CueSheet } from "../../src/types.ts";

type Ev = { t: number; kind?: string };
const ROOT = path.resolve(import.meta.dirname, "../..");

describe("momentsOf and beatEnds: a step beat marked as a clock", () => {
  /* A heavy section's shape: one step beat whose cues are a schedule counted from input or idle (an idle secret at 85 s, 4.2 s long), not times on
     the beat. Unmarked, its end (89.2 s) is a moment and the settle `--log` adds; marked, the sheet ends before it. */
  const cue = (id: string, start: number, dur: number) => ({ id, role: "support", start, dur, ease: "linear", src: "test", motion: "m", rel: "together" });
  const sheet = (clock: boolean) =>
    parseCueSheet({ scene: "t", beats: [{ id: "live", drive: "step", ...(clock ? { clock: true } : {}), cues: [cue("t.release", 0, 12), cue("t.hi", 85, 4.2)] }] });
  it("unmarked, the step beat's end is a moment; marked, it adds none", () => {
    expect(momentsOf([sheet(false)])).toEqual([44600, 89200]);
    expect(momentsOf([sheet(true)])).toEqual([]);
    expect(beatEnds(sheet(true))).toEqual([]);
  });
  it("a time beat before the clock beat keeps its moments", () => {
    const s = parseCueSheet({
      scene: "t",
      beats: [
        { id: "in", drive: "time", dur: 1, hold: 0, cues: [cue("t.in", 0, 1)] },
        { id: "live", drive: "step", clock: true, cues: [cue("t.hi", 85, 4.2)] },
      ],
    });
    expect(momentsOf([s])).toEqual([500, 1000]);
    expect(beatEnds(s)).toEqual([{ id: "in", ms: 1000 }]);
  });
});

describe("logMoments: the --log seek moments", () => {
  it("a recorded log (copied from a ported website tour): a moment falls inside the span of the logged steps (22.88 to 25.08 s), one in each gap, and one after the close", () => {
    const log = JSON.parse(readFileSync(path.join(ROOT, "test/unit/fixtures/prepare-log.json"), "utf8")) as Ev[];
    const ms = logMoments(log, 1400);
    expect(ms.some((m) => m > 22_883 && m < 25_083)).toBe(true);
    expect(ms.some((m) => m > 2_633 && m < 22_883)).toBe(true);
    expect(ms.some((m) => m > 25_083 && m < 27_183)).toBe(true);
    expect(Math.max(...ms)).toBeGreaterThan(27_183 + 1400);
    expect(ms.length).toBeLessThanOrEqual(MAX_LOG_MOMENTS);
  });

  it("scrolls make no gap; a log of scrolls alone gets only the moment after the last event", () => {
    expect(logMoments([{ t: 1, kind: "scroll" }, { t: 2, kind: "scroll" }], 0)).toEqual([2033]);
  });

  it("a stall (a gap event) makes no gap and no moment of its own: it measured a frame, not a viewer", () => {
    expect(logMoments([{ t: 1, kind: "value" }, { t: 1.5, kind: "gap" }, { t: 2, kind: "value" }, { t: 9, kind: "gap" }], 0)).toEqual(logMoments([{ t: 1, kind: "value" }, { t: 2, kind: "value" }], 0));
    expect(logMoments([{ t: 3, kind: "gap" }], 0)).toEqual([]);
  });

  it("caps the list, keeps the last moment, and drops repeats", () => {
    const log: Ev[] = Array.from({ length: 12 }, (_, i) => ({ t: i + 1, kind: "step" }));
    const ms = logMoments(log, 0);
    expect(ms.length).toBe(MAX_LOG_MOMENTS);
    expect(ms[ms.length - 1]).toBe(12_033);
    expect(logMoments([{ t: 1, kind: "step" }, { t: 1, kind: "step" }], 0)).toEqual([1033]);
  });
});

describe("scrubPlan: when the scrub steps in and goes back", () => {
  const cue = (id: string, dur: number) => ({ id, role: "lead", start: 0, dur, ease: "linear", motion: "m", rel: "none", src: "test" });
  const sheet = (beats: unknown[]): CueSheet => ({ scene: "v", beats }) as never;

  it("a sheet with length keeps its trip: half of beat 1, at most a quarter of beat 0's hold, then the drain", () => {
    const p = scrubPlan(sheet([{ id: "a", drive: "time", hold: 1, cues: [cue("a", 1)] }, { id: "b", drive: "time", cues: [cue("b", 1)] }]), 2.4);
    expect(p).not.toBeNull();
    expect(p?.step).toBeCloseTo(1 + 2 * STEP, 9);
    expect(p?.back).toBeCloseTo(1 + 2 * STEP + 0.25, 9);
    expect(p?.end).toBeCloseTo(1 + 2 * STEP + 0.25 + 0.25 / 2.4 + 2 * STEP, 9);
  });

  it("a rail of step beats of length 0: a cut in, two frames, a cut back, and no fixed end (the view's own word says when it rests)", () => {
    const p = scrubPlan(sheet([{ id: "rest", drive: "step", dur: 0, cues: [cue("r", 0)] }, { id: "s1", drive: "step", dur: 0, cues: [cue("s", 0)] }]), 2.4);
    expect(p).not.toBeNull();
    expect(p?.step).toBeCloseTo(2 * STEP, 9);
    expect(p?.back).toBeCloseTo(2 * STEP + CUT_STAY, 9);
    expect(p).toEqual({ step: 2 * STEP, back: 2 * STEP + CUT_STAY, wait: REST_CAP });
    expect(p && "end" in p).toBe(false);
    expect(tripFrom(0, Infinity, 0, 2.4)).toEqual({ step: 0, back: CUT_STAY, wait: REST_CAP });
  });

  it("restTime: REST_FRAMES after the view began to rest, and null when it did not begin or began too late for the wait", () => {
    expect(restTime(1, null)).toBeNull();
    expect(restTime(1, 1.5)).toBeCloseTo(1.5 + REST_FRAMES * STEP, 9);
    // A view that rests across the cut reports a restSince from before the back; the compare still comes after the back.
    expect(restTime(5, 1)).toBeGreaterThanOrEqual(5 + REST_FRAMES * STEP);
    expect(restTime(1, 1 + REST_CAP)).toBeNull();
    expect(restTime(1, 1 + REST_CAP - REST_FRAMES * STEP)).not.toBeNull();
  });

  it("a cut out of a time beat waits at most the room, and is planned whenever that is at least REST_FRAMES + 1 frames", () => {
    const out = (hold: number, drive = "time") => scrubPlan(sheet([{ id: "a", drive, hold, cues: [cue("a", 1)] }, { id: "b", drive: "step", dur: 0, cues: [cue("b", 0)] }]), 2.4);
    expect(out(10)?.wait).toBeCloseTo(10 - CUT_STAY - 4 * STEP, 9);
    expect(out(1)?.wait).toBeCloseTo(1 - CUT_STAY - 4 * STEP, 9);
    expect(out(12)?.wait).toBe(REST_CAP);
    expect(out(0.1)).toBeNull();
    expect(scrubPlan(sheet([{ id: "a", drive: "input", cues: [cue("a", 1)] }, { id: "b", drive: "step", dur: 0, cues: [cue("b", 0)] }]), 2.4)).toBeNull();
  });

  it("the shortest planned wait can still compare: 4 frames plans and compares, 3.5 frames does not plan", () => {
    const room = (wait: number) => CUT_STAY + 4 * STEP + wait;
    const p = tripFrom(0, room(4 * STEP), 0, 2.4);
    expect(p).not.toBeNull();
    // The view rests the frame after the cut back: the compare lands on the last frame of the wait, never past it.
    expect(restTime(p!.back, p!.back + STEP, (p as { wait: number }).wait)).toBeCloseTo(p!.back + 4 * STEP, 9);
    expect(tripFrom(0, room(3.5 * STEP), 0, 2.4)).toBeNull();
  });

  it("the rest failure names the window, not 'never answered'", () => {
    expect(restFailure("v", 10)).toBe('scrub-symmetry: view "v" did not rest for 3 frames by 10 s after the cut back');
  });
});

describe("momentsOf, beatEnds and scrubPlan on a sheet with a side beat: they follow the line the sheet plays by itself", () => {
  const b = (id: string, extra: Record<string, unknown> = {}) => ({ id, drive: "time", dur: 1, hold: 1, cues: [], ...extra });
  // a, then b, then c play by themselves; s hangs off a beside b and is reached only by go().
  const tree = parseCueSheet({ scene: "t", beats: [b("a"), b("b"), b("s", { after: "a", dur: 7 }), b("c", { after: "b" })] });
  it("the moments are those of a, b and c; the side beat adds none", () => {
    expect(momentsOf([tree])).toEqual([500, 1000, 2500, 3000, 4500, 5000]);
    expect(beatEnds(tree).map((e) => e.id)).toEqual(["a", "b", "c"]);
  });
  it("the scrub trips into the beat that follows the first, not the beat written second", () => {
    const side = parseCueSheet({ scene: "t", beats: [b("a"), b("s", { dur: 7 }), b("b", { after: "a" })] });
    // s is written second and hangs off a by default, so it is the line here: the trip is timed by its 7 s
    const line = parseCueSheet({ scene: "t", beats: [b("a"), b("s", { dur: 7 })] });
    expect(scrubPlan(side, 2.4)).toEqual(scrubPlan(line, 2.4));
  });
});

describe("replayMoments", () => {
  const cue = { id: "c", role: "lead", start: 0, dur: 0.8, ease: "linear", motion: "m", rel: "none", src: "test" } as const;
  const sheet: CueSheet = { scene: "s", beats: [{ id: "a", drive: "time", cues: [cue] }, { id: "b", drive: "time", cues: [cue] }, { id: "side", drive: "time", after: "a", cues: [cue] }] };

  it("goes through each beat of the line, past the hold a sheet gets by itself, and through them again from each input", () => {
    expect(replayMoments(sheet, [])).toEqual([100, 200, 300, 400, 500, 600, 700, 800, 900, 3900, 4000, 4100, 4200, 4300, 4400, 4500, 4600, 4720]);
    expect(replayMoments(sheet, [10]).slice(-1)).toEqual([14_720]);
  });

  it("keeps the last moment when there are too many", () => {
    const long: CueSheet = { scene: "s", beats: Array.from({ length: 40 }, (_, i) => ({ id: `b${i}`, drive: "time" as const, cues: [{ ...cue, id: `c${i}` }] })) };
    const all = replayMoments(long, []);
    expect(all.length).toBeLessThanOrEqual(121);
    // The clock leaves each beat up to a step late, so a long sheet ends later than its beats add up to: the last moment must be past that.
    const clock = createBeatClock(long);
    for (let t = 0; t < (all.at(-1) as number) / 1000; t += STEP) clock.step(STEP);
    expect(clock.p.every((p) => p === 1)).toBe(true);
  });
});
