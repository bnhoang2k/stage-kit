import { describe, expect, it } from "vitest";
import { beatParents, createBeatClock, nextBeat, onBeatPath } from "../../src/clock/beat-clock.ts";
import { EASES, springEase } from "../../src/clock/ease.ts";
import type { Beat, CueSheet, Drive } from "../../src/types.ts";

/** A beat whose single linear cue runs `dur` seconds. */
function beat(id: string, drive: Drive, dur: number, extra: Partial<Beat> = {}): Beat {
  return {
    id,
    drive,
    cues: [{ id: id + "-cue", role: "lead", start: 0, dur, ease: "linear", src: "test", motion: "m", rel: "none" }],
    ...extra,
  };
}

const sheetOf = (...beats: Beat[]): CueSheet => ({ scene: "t", beats });
const threeTime = () => sheetOf(beat("a", "time", 0.6), beat("b", "time", 0.6), beat("c", "time", 0.6));

describe("beat clock", () => {
  it("p of a 0.6 s time beat is 0.5 after step(0.3)", () => {
    const c = createBeatClock(threeTime());
    c.step(0.3);
    expect(c.p[0]).toBeCloseTo(0.5, 12);
    expect(c.at()).toBeCloseTo(0.3, 12);
  });

  it("a beat's dur defaults to the end of its last cue", () => {
    const c = createBeatClock(
      sheetOf({
        id: "a",
        drive: "time",
        cues: [
          { id: "x", role: "lead", start: 0, dur: 0.4, ease: "linear", src: "t", motion: "m", rel: "r" },
          { id: "y", role: "support", start: 0.2, dur: 0.5, ease: "linear", src: "t", motion: "m", rel: "r" },
        ],
      }),
    );
    c.step(0.35);
    expect(c.p[0]).toBeCloseTo(0.5, 12);
  });

  it("a beat waits for its delay before it moves", () => {
    const c = createBeatClock(sheetOf(beat("a", "time", 1, { delay: 0.5 })));
    c.step(0.4);
    expect(c.p[0]).toBe(0);
    c.step(0.3); // 0.2 s of this step is past the delay
    expect(c.p[0]).toBeCloseTo(0.2, 12);
  });

  it("skip catches up 3x", () => {
    const c = createBeatClock(threeTime());
    c.go(2);
    c.step(0.1);
    expect(c.p[0]).toBeCloseTo(0.5, 12); // 3 * 0.1 / 0.6
    expect(c.p[1]).toBeCloseTo(0.5, 12);
    expect(c.p[2]).toBeCloseTo(1 / 6, 12); // the current beat keeps the forward rate
    c.step(0.1); // passed beats finish in one third of their dur: 0.2 s in all
    expect(c.p[0]).toBe(1);
    expect(c.p[1]).toBe(1);
    expect(c.p[2]).toBeCloseTo(1 / 3, 12);
  });

  it("back() replays the reveal in reverse", () => {
    const c = createBeatClock(threeTime());
    c.go(2);
    c.step(1);
    expect(c.p).toEqual([1, 1, 1]);
    c.back();
    expect(c.beat).toBe(1);
    expect(c.dir).toBe(-1);
    c.step(0.1);
    expect(c.p[2]).toBeCloseTo(1 - (0.1 / 0.6) * 2.4, 12); // drains at 2.4x the forward rate
    expect(c.p[1]).toBe(1);
    c.step(1);
    expect(c.p[2]).toBe(0);
    expect(c.p[1]).toBe(1);
  });

  it("go() back past several beats drains every later beat", () => {
    const c = createBeatClock(threeTime());
    c.go(2);
    c.step(1);
    c.go(0);
    c.step(0.05);
    expect(c.p[1]).toBeCloseTo(1 - (0.05 / 0.6) * 2.4, 12);
    expect(c.p[2]).toBeCloseTo(1 - (0.05 / 0.6) * 2.4, 12);
    expect(c.p[0]).toBe(1);
  });

  it("go() rejects a beat outside the sheet", () => {
    const c = createBeatClock(threeTime());
    expect(() => c.go(3)).toThrow(RangeError);
    expect(() => c.go(-1)).toThrow(RangeError);
    expect(() => c.go(0.5)).toThrow(RangeError);
  });

  it("a time beat advances after delay + dur + hold, and the last beat never advances", () => {
    const c = createBeatClock(sheetOf(beat("a", "time", 0.6, { delay: 0.2, hold: 1 }), beat("b", "time", 0.6)));
    c.step(1.79); // 0.2 + 0.6 + 1 = 1.8 s
    expect(c.beat).toBe(0);
    c.step(0.02);
    expect(c.beat).toBe(1);
    expect(c.dir).toBe(1);
    c.step(100);
    expect(c.beat).toBe(1);
    expect(c.p[1]).toBe(1);
  });

  it("a time beat holds for 3 s by default", () => {
    const c = createBeatClock(threeTime());
    c.step(3.5); // 0.6 + 3 = 3.6 s
    expect(c.beat).toBe(0);
    c.step(0.2);
    expect(c.beat).toBe(1);
  });

  it("a step beat plays to 1, then waits for advance()", () => {
    const c = createBeatClock(sheetOf(beat("a", "step", 0.6), beat("b", "step", 0.6)));
    c.step(10);
    expect(c.beat).toBe(0);
    expect(c.p[0]).toBe(1);
    c.advance();
    expect(c.beat).toBe(1);
    expect(c.dir).toBe(1);
  });

  it("advance() on the last beat stays put", () => {
    const c = createBeatClock(sheetOf(beat("a", "step", 0.6)));
    c.advance();
    expect(c.beat).toBe(0);
    expect(c.dir).toBe(0);
  });

  it("an input beat holds p at 0 and waiting true through step(10), then moves after input()", () => {
    const c = createBeatClock(sheetOf(beat("a", "input", 0.6), beat("b", "step", 0.6)));
    expect(c.waiting).toBe(true);
    c.step(10);
    expect(c.p[0]).toBe(0);
    expect(c.waiting).toBe(true);
    expect(c.beat).toBe(0);
    c.input();
    expect(c.waiting).toBe(false);
    c.step(0.3);
    expect(c.p[0]).toBeCloseTo(0.5, 12);
    c.step(3.2); // 0.3 + 3.2 = 3.5 s since input(); the beat ends at 0.6 + 3 = 3.6 s
    expect(c.beat).toBe(0);
    c.step(0.4);
    expect(c.beat).toBe(1);
  });

  it("input() does nothing on a beat that is not an input beat", () => {
    const c = createBeatClock(threeTime());
    c.input();
    expect(c.waiting).toBe(false);
    c.step(0.3);
    expect(c.p[0]).toBeCloseTo(0.5, 12);
  });

  it("a skipped input beat catches up without input", () => {
    const c = createBeatClock(sheetOf(beat("a", "input", 0.6), beat("b", "step", 0.6)));
    c.go(1);
    c.step(0.2);
    expect(c.p[0]).toBe(1);
  });

  it("a scroll beat follows scroll(), clamped, and never auto-advances", () => {
    const c = createBeatClock(sheetOf(beat("a", "scroll", 1), beat("b", "step", 1)));
    c.scroll(0.4);
    expect(c.p[0]).toBe(0.4);
    c.step(10);
    expect(c.p[0]).toBe(0.4);
    expect(c.beat).toBe(0);
    c.scroll(1.7);
    expect(c.p[0]).toBe(1);
    c.scroll(-2);
    expect(c.p[0]).toBe(0);
  });

  it("dir is 1 or -1 after navigation and 0 once every beat has settled", () => {
    const c = createBeatClock(threeTime());
    expect(c.dir).toBe(0);
    c.step(0.6);
    expect(c.dir).toBe(0);
    c.advance();
    expect(c.dir).toBe(1);
    c.step(0.3);
    expect(c.dir).toBe(1);
    c.step(0.3);
    expect(c.dir).toBe(0);
    c.back();
    expect(c.dir).toBe(-1);
    c.step(0.1);
    expect(c.dir).toBe(-1);
    c.step(1);
    expect(c.dir).toBe(0);
  });

  it("a beat entered backward does not auto-advance until the next forward move", () => {
    const c = createBeatClock(threeTime());
    c.go(2);
    c.step(1);
    c.back();
    for (let i = 0; i < 10; i++) c.step(1);
    expect(c.beat).toBe(1);
    expect(c.p).toEqual([1, 1, 0]);
    c.advance();
    expect(c.beat).toBe(2);
  });

  it("go() to a lower beat also holds the auto-advance", () => {
    const c = createBeatClock(threeTime());
    c.go(2);
    c.step(1);
    c.go(0);
    c.step(10);
    expect(c.beat).toBe(0);
  });

  it("an input beat waits again after it is rewound and re-entered", () => {
    const c = createBeatClock(sheetOf(beat("a", "time", 0.6), beat("b", "input", 0.6), beat("c", "step", 0.6)));
    c.step(3.7); // 0.6 + 3 = 3.6 s: beat a moves on
    expect(c.beat).toBe(1);
    expect(c.waiting).toBe(true);
    c.input();
    c.step(0.6);
    expect(c.p[1]).toBe(1);
    c.back();
    c.step(1);
    expect(c.p[1]).toBe(0);
    c.advance();
    expect(c.beat).toBe(1);
    expect(c.waiting).toBe(true);
    c.step(10);
    expect(c.p[1]).toBe(0);
    expect(c.beat).toBe(1);
    c.input();
    c.step(0.3);
    expect(c.p[1]).toBeCloseTo(0.5, 12);
  });

  it("a skip past an input beat counts as its interaction", () => {
    const c = createBeatClock(sheetOf(beat("a", "input", 0.6), beat("b", "step", 0.6)));
    c.go(1);
    c.back();
    expect(c.waiting).toBe(false);
  });

  it("dir returns to 0 after back() onto a skipped input beat", () => {
    const c = createBeatClock(sheetOf(beat("a", "input", 0.6), beat("b", "step", 0.6)));
    c.go(1);
    c.step(0.5);
    c.back();
    for (let i = 0; i < 200; i++) c.step(1 / 60);
    expect(c.dir).toBe(0);
    expect(c.p).toEqual([1, 0]);
  });

  it("reset() returns every p to 0, the beat to 0 and dir to 0", () => {
    const c = createBeatClock(sheetOf(beat("a", "input", 0.6), beat("b", "step", 0.6)));
    c.input();
    c.go(1);
    c.step(1);
    c.reset();
    expect(c.p).toEqual([0, 0]);
    expect(c.beat).toBe(0);
    expect(c.dir).toBe(0);
    expect(c.waiting).toBe(true);
  });
});

describe("beat clock k(cueId)", () => {
  const sheet = sheetOf(
    {
      id: "a",
      drive: "time",
      dur: 0.6,
      cues: [{ id: "card", role: "lead", start: 0.1, dur: 0.4, ease: "out4", src: "t", motion: "m", rel: "r" }],
    },
    beat("b", "step", 0.6),
  );

  it("equals EASES[ease]((localT - start) / dur) clamped to 0..1", () => {
    const c = createBeatClock(sheet);
    expect(c.k("card")).toBe(0);
    for (const dt of [0.05, 0.1, 0.1, 0.2, 0.2]) {
      c.step(dt);
      const x = Math.min(1, Math.max(0, (c.at() - 0.1) / 0.4));
      expect(c.k("card")).toBeCloseTo(EASES.out4(x), 12);
    }
    expect(c.k("card")).toBe(1);
  });

  it("a passed beat's cues read their end values", () => {
    const c = createBeatClock(sheet);
    c.go(1);
    c.step(0.2); // beat 0 catches up: 3 * 0.2 / 0.6 = 1
    expect(c.k("card")).toBe(1);
  });

  it("a later beat's cues drain back to 0", () => {
    const c = createBeatClock(sheet);
    c.go(1);
    c.step(1);
    c.back();
    c.step(1);
    expect(c.k("b-cue")).toBe(0);
    expect(c.k("card")).toBe(1);
  });

  it("a spring cue overshoots 1 and settles at 1", () => {
    const spring = { visualDuration: 0.3, bounce: 0.4 };
    const c = createBeatClock(
      sheetOf({
        id: "a",
        drive: "time",
        cues: [{ id: "pop", role: "lead", start: 0, spring, src: "t", motion: "m", rel: "r" }],
      }),
    );
    const sp = springEase(spring.visualDuration, spring.bounce);
    let peak = 0;
    for (let i = 0; i < 400; i++) {
      c.step(sp.dur / 200);
      peak = Math.max(peak, c.k("pop"));
    }
    expect(peak).toBeGreaterThan(1);
    expect(c.k("pop")).toBe(1);
    expect(c.at()).toBeCloseTo(sp.dur, 9); // the beat's dur is the spring's own dur
  });

  it("throws for an unknown cue id", () => {
    expect(() => createBeatClock(sheet).k("nope")).toThrow();
  });
  it("settle puts earlier beats and the current beat at 1 and later beats at 0, even for a waiting input beat", () => {
    const c = createBeatClock(sheetOf(beat("a", "time", 0.6), beat("b", "input", 0.6), beat("c", "time", 0.6)));
    c.step(0.2);
    c.settle();
    expect([...c.p]).toEqual([1, 0, 0]);
    c.go(1);
    expect(c.waiting).toBe(true);
    c.settle();
    expect([...c.p]).toEqual([1, 1, 0]);
    expect(c.waiting).toBe(true); // it shows its end state but is still not triggered
    c.step(5);
    expect(c.beat).toBe(1);
  });
});

describe("beat clock place", () => {
  it("puts earlier beats complete, the beat at the fraction and later beats at their start", () => {
    const c = createBeatClock(threeTime());
    c.place(1, 0.5);
    expect(c.beat).toBe(1);
    expect([...c.p]).toEqual([1, 0.5, 0]);
    expect(c.at()).toBeCloseTo(0.3, 12);
  });

  it("triggers an input beat so it does not wait, and sets a scroll beat's progress", () => {
    const c = createBeatClock(sheetOf(beat("a", "time", 0.6), beat("b", "input", 0.6), beat("c", "scroll", 0.6)));
    c.place(1, 0.25);
    expect(c.waiting).toBe(false);
    expect(c.p[1]).toBe(0.25);
    c.place(2, 0.5);
    c.step(1);
    expect(c.p[2]).toBe(0.5);
  });

  it("throws for a beat the sheet does not have", () => {
    expect(() => createBeatClock(threeTime()).place(3, 0)).toThrow(RangeError);
  });
});

describe("beat clock: still (a step of any length changes nothing)", () => {
  /** Steps `c` by `dt` and says whether p, the beat or anything a later step reads moved. */
  const moves = (c: ReturnType<typeof createBeatClock>, dt: number): boolean => {
    const before = JSON.stringify({ p: [...c.p], beat: c.beat, at: c.at() });
    c.step(dt);
    return JSON.stringify({ p: [...c.p], beat: c.beat, at: c.at() }) !== before;
  };

  it("a time beat that plays is not still", () => {
    const c = createBeatClock(threeTime());
    expect(c.still).toBe(false);
    c.step(0.3);
    expect(c.still).toBe(false);
  });

  it("a time beat at its end, in its hold, is not still: the hold ends in a move on to the next beat", () => {
    const c = createBeatClock(threeTime());
    c.step(0.7);
    expect(c.p[0]).toBe(1);
    expect(c.beat).toBe(0);
    expect(c.still).toBe(false);
    // the proof: a long step moves on
    expect(moves(c, 3)).toBe(true);
    expect(c.beat).toBe(1);
  });

  it("the last time beat at its end is still, and no step moves it", () => {
    const c = createBeatClock(threeTime());
    c.go(2);
    for (let i = 0; i < 20; i++) c.step(0.1);
    expect(c.still).toBe(true);
    expect(moves(c, 10)).toBe(false);
  });

  it("a step beat at its end waits for advance(): still", () => {
    const c = createBeatClock(sheetOf(beat("a", "step", 0.6), beat("b", "step", 0.6)));
    expect(c.still).toBe(false);
    c.step(0.7);
    expect(c.still).toBe(true);
    expect(moves(c, 10)).toBe(false);
    c.advance();
    expect(c.still).toBe(false);
  });

  it("an input beat that waits is still; once triggered it plays", () => {
    const c = createBeatClock(sheetOf(beat("a", "input", 0.6), beat("b", "time", 0.6)));
    expect(c.waiting).toBe(true);
    expect(c.still).toBe(true);
    c.input();
    expect(c.still).toBe(false);
  });

  it("a scroll beat is still: its p moves only by scroll()", () => {
    const c = createBeatClock(sheetOf(beat("a", "scroll", 1), beat("b", "time", 0.6)));
    c.scroll(0.4);
    expect(c.still).toBe(true);
    expect(moves(c, 1)).toBe(false);
  });

  it("a beat entered backward holds at its end (no auto-advance): still once the later beats drained", () => {
    const c = createBeatClock(threeTime());
    c.go(1);
    for (let i = 0; i < 30; i++) c.step(0.1);
    c.back();
    expect(c.still).toBe(false);
    for (let i = 0; i < 30; i++) c.step(0.1);
    expect(c.beat).toBe(0);
    expect(c.still).toBe(true);
    expect(moves(c, 10)).toBe(false);
  });

  it("a beat with a delay is not still before it starts", () => {
    const c = createBeatClock(sheetOf(beat("a", "step", 0.6, { delay: 1 })));
    c.step(0.5);
    expect(c.p[0]).toBe(0);
    expect(c.still).toBe(false);
  });
});

describe("beat clock: side beats (`after` names the beat a beat hangs off)", () => {
  // a is the root; b then c follow it in a line; s hangs off a, beside b.
  const tree = () => sheetOf(beat("a", "step", 0.6), beat("b", "step", 0.6), beat("c", "step", 0.6), beat("s", "step", 0.6, { after: "a" }));
  const settleAt = (c: ReturnType<typeof createBeatClock>, target: number) => {
    c.go(target);
    c.step(5);
    c.step(5);
  };

  it("a side beat plays and the line beside it stays at 0", () => {
    const c = createBeatClock(tree());
    c.step(1);
    c.go(3);
    c.step(0.3);
    expect([...c.p]).toEqual([1, 0, 0, 0.5]);
    c.step(1);
    expect([...c.p]).toEqual([1, 0, 0, 1]);
    expect(c.still).toBe(true);
    expect(c.dir).toBe(0);
  });

  it("go() across branches drains the beats left behind while the side beat plays", () => {
    const c = createBeatClock(tree());
    settleAt(c, 2);
    expect([...c.p]).toEqual([1, 1, 1, 0]);
    c.go(3);
    expect(c.dir).toBe(1);
    c.step(0.05);
    expect(c.p[0]).toBe(1);
    expect(c.p[1]).toBeCloseTo(1 - (0.05 / 0.6) * 2.4, 12);
    expect(c.p[2]).toBeCloseTo(1 - (0.05 / 0.6) * 2.4, 12);
    expect(c.p[3]).toBeCloseTo(0.05 / 0.6, 12);
  });

  it("go() from a side beat onto the line drains the side beat", () => {
    const c = createBeatClock(tree());
    settleAt(c, 3);
    c.go(1);
    c.step(0.05);
    expect(c.p[3]).toBeCloseTo(1 - (0.05 / 0.6) * 2.4, 12);
    expect(c.p[1]).toBeCloseTo(0.05 / 0.6, 12);
    c.step(5);
    expect([...c.p]).toEqual([1, 1, 0, 0]);
  });

  it("back() goes to the beat a beat hangs off, and advance() takes the first beat that follows", () => {
    const c = createBeatClock(tree());
    settleAt(c, 3);
    c.back();
    expect(c.beat).toBe(0);
    expect(c.dir).toBe(-1);
    c.advance();
    expect(c.beat).toBe(1);
    c.go(3);
    c.advance();
    expect(c.beat).toBe(3); // nothing follows s
  });

  it("a time beat moves on to the first beat that follows it, and a side time beat with nothing after it stays", () => {
    const c = createBeatClock(sheetOf(beat("a", "time", 0.6, { hold: 1 }), beat("b", "step", 0.6), beat("s", "time", 0.6, { after: "a", hold: 1 })));
    c.step(0.6);
    c.step(1.01);
    expect(c.beat).toBe(1);
    c.go(2);
    c.step(5);
    c.step(5);
    expect(c.beat).toBe(2);
    expect(c.still).toBe(true);
  });

  it("an input beat on the way to the target counts as triggered and catches up 3x", () => {
    const c = createBeatClock(sheetOf(beat("a", "step", 0.6), beat("b", "input", 0.6), beat("c", "step", 0.6), beat("s", "input", 0.6, { after: "a" })));
    c.step(1);
    c.go(2);
    c.step(0.1);
    expect(c.p[1]).toBeCloseTo((0.1 / 0.6) * 3, 12);
    expect(c.p[2]).toBeCloseTo(0.1 / 0.6, 12);
    c.go(3);
    expect(c.waiting).toBe(true); // the target itself still waits for its input
    c.input();
    c.step(5);
    c.step(5);
    expect([...c.p]).toEqual([1, 0, 0, 1]);
    c.go(1);
    expect(c.waiting).toBe(true); // b drained to 0, so it waits again
  });

  it("settle() and place() fill the beats on the way and empty the rest", () => {
    const c = createBeatClock(tree());
    settleAt(c, 2);
    c.go(3);
    c.settle();
    expect([...c.p]).toEqual([1, 0, 0, 1]);
    c.place(3, 0.5);
    expect(c.beat).toBe(3);
    expect([...c.p]).toEqual([1, 0, 0, 0.5]);
    c.place(2, 0.25);
    expect([...c.p]).toEqual([1, 1, 0.25, 0]);
  });

  it("rejects an `after` that names no earlier beat", () => {
    expect(() => createBeatClock(sheetOf(beat("a", "step", 0.6), beat("b", "step", 0.6, { after: "z" })))).toThrow(RangeError);
    expect(() => createBeatClock(sheetOf(beat("a", "step", 0.6), beat("b", "step", 0.6, { after: "b" })))).toThrow(RangeError);
    expect(() => createBeatClock(sheetOf(beat("a", "step", 0.6, { after: "b" }), beat("b", "step", 0.6)))).toThrow(RangeError);
  });

  it("rejects a beat with no `after` written right after a side beat", () => {
    expect(() => createBeatClock(sheetOf(beat("a", "step", 0.6), beat("s", "step", 0.6, { after: "a" }), beat("b", "step", 0.6)))).toThrow("it follows a side beat");
  });

  it("beatParents gives each beat the index it hangs off, and onBeatPath says which beats lead to one", () => {
    const parents = beatParents(tree());
    expect(parents).toEqual([-1, 0, 1, 0]);
    expect([0, 1, 2, 3].map((i) => onBeatPath(parents, 3, i))).toEqual([true, false, false, true]);
    expect([0, 1, 2, 3].map((i) => onBeatPath(parents, 2, i))).toEqual([true, true, true, false]);
    expect(nextBeat(parents, 0)).toBe(1);
    expect(nextBeat(parents, 3)).toBe(-1);
  });
});
