import { describe, expect, it } from "vitest";
import { createBeatClock } from "../../src/clock/beat-clock.ts";
import { createInputLog, logNavigation } from "../../src/stage/input-log.ts";
import type { InputEvent } from "../../src/stage/input-log.ts";
import { fedAt, placeBeat, seek, seekPlan } from "../../src/stage/seek.ts";
import type { SeekHost } from "../../src/stage/seek.ts";
import type { Beat, CueSheet } from "../../src/types.ts";

type Call = { kind: "reset" } | { kind: "step"; dt: number; draw: boolean } | { kind: "deliver"; e: InputEvent };

function host(): { h: SeekHost; calls: Call[] } {
  const calls: Call[] = [];
  return {
    calls,
    h: {
      reset: () => void calls.push({ kind: "reset" }),
      deliver: (e) => void calls.push({ kind: "deliver", e }),
      step: (dt, draw) => void calls.push({ kind: "step", dt, draw }),
    },
  };
}
const steps = (calls: Call[]) => calls.filter((c): c is Extract<Call, { kind: "step" }> => c.kind === "step");

describe("seek", () => {
  it("steps in whole 1/60 s steps and one shorter step, and draws only the last", () => {
    const { h, calls } = host();
    seek(h, 105);
    const s = steps(calls);
    expect(calls[0]).toEqual({ kind: "reset" });
    expect(s).toHaveLength(7);
    for (const x of s.slice(0, 6)) expect(x.dt).toBeCloseTo(1 / 60, 12);
    expect(s[6]?.dt).toBeCloseTo(0.105 - 6 / 60, 12);
    expect(s.map((x) => x.draw)).toEqual([false, false, false, false, false, false, true]);
  });
  it("takes a time that is a whole number of steps as whole steps only", () => {
    const { h, calls } = host();
    seek(h, 4200);
    expect(steps(calls)).toHaveLength(252);
  });
  it("draws once for a seek to 0", () => {
    const { h, calls } = host();
    seek(h, 0);
    expect(steps(calls)).toEqual([{ kind: "step", dt: 0, draw: true }]);
  });
  it("feeds an event before the first step that starts at or after its time, in time order", () => {
    const { h, calls } = host();
    const late: InputEvent = { t: 0.05, kind: "input", owner: "a" };
    const early: InputEvent = { t: 0, kind: "step", owner: "a" };
    seek(h, 200, [late, early]);
    const at = (e: InputEvent) => calls.findIndex((c) => c.kind === "deliver" && c.e === e);
    expect(at(early)).toBe(1);
    // The step that starts at 0.05 s is the 4th: three whole steps (0.05 s) came before it.
    expect(calls.slice(0, at(late)).filter((c) => c.kind === "step")).toHaveLength(3);
  });
  it("fedAt: the page time of the step a seek feeds an event before, as seekPlan feeds it", () => {
    const STEP = 1 / 60;
    for (const t of [0, 1e-12, 0.001, STEP, STEP + 1e-6, 0.0234, 0.43, 2.6167, 30.0001]) {
      const plan = seekPlan(t * 1000 + 100, [{ t, kind: "input", owner: "film" }]);
      const i = plan.fed[0]!.step;
      let start = 0;
      for (let k = 0; k < i; k++) start += plan.dt(k);
      expect(fedAt(t), `t ${t}`).toBe(start);
      expect(fedAt(t)).toBeGreaterThanOrEqual(t - 1e-9);
      expect(fedAt(t) - t).toBeLessThan(STEP);
    }
  });

  it("drops an event after the start of the last step, and rejects a bad time", () => {
    const { h, calls } = host();
    const after: InputEvent = { t: 1, kind: "scroll", y: 5 };
    seek(h, 500, [after]);
    expect(calls.some((c) => c.kind === "deliver")).toBe(false);
    expect(() => seek(h, -1)).toThrow(RangeError);
    expect(() => seek(h, Number.NaN)).toThrow(RangeError);
  });
});

describe("input log", () => {
  it("records, loads a copy and clears", () => {
    const log = createInputLog();
    const e: InputEvent = { t: 1, kind: "scroll", y: 3 };
    log.push(e);
    expect(log.events()).toEqual([e]);
    const src = [e, e];
    log.load(src);
    src.pop();
    expect(log.events()).toHaveLength(2);
    log.clear();
    expect(log.events()).toHaveLength(0);
  });
  it("logs advance, back and input of a wrapped clock and still drives the real one", () => {
    const sheet: CueSheet = { scene: "s", beats: [{ id: "a", drive: "input", cues: [] }, { id: "b", drive: "step", cues: [] }, { id: "c", drive: "step", cues: [] }] };
    const clock = createBeatClock(sheet);
    const seen: InputEvent[] = [];
    const wrapped = logNavigation(clock, "s", (e) => void seen.push(e), () => 2);
    wrapped.input();
    wrapped.advance();
    wrapped.back();
    expect(seen).toEqual([
      { t: 2, kind: "input", owner: "s" },
      { t: 2, kind: "step", owner: "s" },
      { t: 2, kind: "back", owner: "s" },
    ]);
    expect(clock.beat).toBe(0);
    expect(wrapped.beat).toBe(0);
  });
});

describe("placeBeat", () => {
  const sheet: CueSheet = {
    scene: "s",
    beats: [
      { id: "a", drive: "time", dur: 1, cues: [] },
      { id: "b", drive: "time", dur: 2, cues: [] },
      { id: "c", drive: "time", dur: 2, cues: [] },
    ],
  };
  it("builds earlier beats, starts the beat at 0 and plays t seconds into it", () => {
    const c = createBeatClock(sheet);
    placeBeat(c, 2, 0.5);
    expect(c.beat).toBe(2);
    expect(c.p[0]).toBe(1);
    expect(c.p[1]).toBe(1);
    expect(c.p[2]).toBeCloseTo(0.25, 9);
  });
  it("places beat 0 and rejects a beat the sheet does not have", () => {
    const c = createBeatClock(sheet);
    placeBeat(c, 0, 1);
    expect(c.p[0]).toBeCloseTo(1, 9);
    expect(() => placeBeat(c, 3, 0)).toThrow(RangeError);
  });
});

describe("placeBeat plays t seconds of the beat, whatever starts it", () => {
  const first: Beat = { id: "a", drive: "time", dur: 1, cues: [] };
  /** Where beat `beat` of a two-beat sheet stands 0.5 s in, for a beat of this kind that lasts 2 s. */
  const at = (over: Partial<Beat>, beat: 0 | 1): number => {
    const own: Beat = { id: "b", drive: "time", dur: 2, cues: [], ...over };
    const c = createBeatClock({ scene: "s", beats: beat === 0 ? [own, { ...first, id: "z" }] : [first, own] });
    placeBeat(c, beat, 0.5);
    expect(c.beat).toBe(beat);
    return c.p[beat] ?? Number.NaN;
  };
  for (const beat of [0, 1] as const) {
    it(`a time beat, a step beat and an input beat, as beat ${beat}`, () => {
      expect(at({ drive: "time" }, beat)).toBeCloseTo(0.25, 9);
      expect(at({ drive: "step" }, beat)).toBeCloseTo(0.25, 9);
      expect(at({ drive: "input" }, beat), "an input beat plays from its input").toBeCloseTo(0.25, 9);
    });
    it(`waits a delay out first, as live play does, as beat ${beat}`, () => {
      expect(at({ drive: "time", delay: 0.2 }, beat)).toBeCloseTo(0.15, 9);
      expect(at({ drive: "input", delay: 0.2 }, beat)).toBeCloseTo(0.15, 9);
    });
    it(`leaves a scroll beat at its start, as beat ${beat}: the scroll moves it, not time`, () => {
      expect(at({ drive: "scroll" }, beat)).toBe(0);
    });
  }
  it("an input beat put at 0 s has just had its input: it stands at its start and no longer waits", () => {
    const c = createBeatClock({ scene: "s", beats: [first, { id: "b", drive: "input", dur: 2, cues: [] }] });
    placeBeat(c, 1, 0);
    expect({ p: [...c.p], waiting: c.waiting, dir: c.dir }).toEqual({ p: [1, 0], waiting: false, dir: 1 });
  });
});

describe("placeBeat on a side beat", () => {
  const sheet: CueSheet = {
    scene: "s",
    beats: [
      { id: "a", drive: "time", dur: 1, cues: [] },
      { id: "b", drive: "time", dur: 2, cues: [] },
      { id: "s", drive: "time", dur: 2, after: "a", cues: [] },
    ],
  };
  it("builds the beat it hangs off, leaves the line beside it at 0 and plays t seconds into it", () => {
    const c = createBeatClock(sheet);
    placeBeat(c, 2, 0.5);
    expect(c.beat).toBe(2);
    expect(c.p[0]).toBe(1);
    expect(c.p[1]).toBe(0);
    expect(c.p[2]).toBeCloseTo(0.25, 9);
  });
});
