import { describe, expect, it } from "vitest";
import { CueSheetError, parseCueSheet } from "../../src/clock/cue-sheet.ts";
import { cueTable } from "../../src/clock/cue-table.ts";

// An example cue sheet.
type Json = { scene: string; beats: { id: string; drive: string; hold?: number; cues: Record<string, unknown>[] }[] };
const specSheet: Json = {
  scene: "prepare",
  beats: [
    {
      id: "lift",
      drive: "time",
      hold: 1.5,
      cues: [
        { id: "card", role: "lead", start: 0, dur: 0.6, ease: "out4", src: "scene/timeline.ts", motion: "rise 12px", rel: "none" },
        {
          id: "glow",
          role: "decoration",
          start: 0.08,
          spring: { visualDuration: 0.25, bounce: 0.05 },
          src: "motion-kit bar <slug>, knobs choreo",
          motion: "fade",
          rel: "together with card",
        },
      ],
    },
  ],
};

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** The spec sheet with its first cue changed by `edit`. */
function withCard(edit: (card: Record<string, unknown>) => void): unknown {
  const s = clone(specSheet);
  edit(s.beats[0]!.cues[0] as unknown as Record<string, unknown>);
  return s;
}

function failure(json: unknown): CueSheetError {
  try {
    parseCueSheet(json);
  } catch (e) {
    expect(e).toBeInstanceOf(CueSheetError);
    return e as CueSheetError;
  }
  throw new Error("parseCueSheet did not throw");
}

describe("parseCueSheet", () => {
  it("parses a valid two-beat sheet", () => {
    const sheet = clone(specSheet);
    sheet.beats.push({
      id: "settle",
      drive: "step",
      cues: [{ id: "label", role: "support", start: 0.2, dur: 0.3, ease: "linear", src: "brief", motion: "fade", rel: "overlaps card" }] as never,
    });
    const parsed = parseCueSheet(sheet);
    expect(parsed.scene).toBe("prepare");
    expect(parsed.beats.map((b) => b.id)).toEqual(["lift", "settle"]);
    expect(parsed.beats[0]!.hold).toBe(1.5);
    expect(parsed.beats[0]!.cues[1]).toMatchObject({ id: "glow", spring: { visualDuration: 0.25, bounce: 0.05 } });
  });

  it("cue-source: a cue without src throws naming the cue", () => {
    const err = failure(withCard((c) => delete c["src"]));
    expect(err.message).toContain("card");
    expect(err.id).toBe("card");
  });
  it("cue-source: an empty src throws", () => {
    expect(failure(withCard((c) => (c["src"] = "  "))).id).toBe("card");
  });
  it("an unknown ease throws naming the cue", () => {
    const err = failure(withCard((c) => (c["ease"] = "wobble")));
    expect(err.id).toBe("card");
    expect(err.message).toContain("wobble");
  });
  it("an ease named like an object property is unknown", () => {
    expect(failure(withCard((c) => (c["ease"] = "toString"))).id).toBe("card");
  });
  it("a duplicate cue id throws, across beats too", () => {
    const sheet = clone(specSheet);
    sheet.beats.push({ id: "two", drive: "step", cues: [clone(sheet.beats[0]!.cues[0]!)] });
    expect(failure(sheet).message).toMatch(/card.*duplicate/);
  });
  it("a cue with both dur+ease and spring throws", () => {
    const err = failure(withCard((c) => (c["spring"] = { visualDuration: 0.2, bounce: 0 })));
    expect(err.id).toBe("card");
  });
  it("a cue with neither dur+ease nor spring throws", () => {
    expect(failure(withCard((c) => { delete c["dur"]; delete c["ease"]; })).id).toBe("card");
  });
  it("dur without ease throws", () => {
    expect(failure(withCard((c) => delete c["ease"])).id).toBe("card");
  });
  it("a negative or non-finite timing number throws", () => {
    expect(failure(withCard((c) => (c["start"] = -0.1))).id).toBe("card");
    expect(failure(withCard((c) => (c["dur"] = Number.POSITIVE_INFINITY))).id).toBe("card");
    expect(failure(withCard((c) => (c["dur"] = Number.NaN))).id).toBe("card");
    expect(failure(withCard((c) => (c["dur"] = "0.6"))).id).toBe("card");
  });
  it("a spring with a bad number throws", () => {
    const sheet = clone(specSheet);
    (sheet.beats[0]!.cues[1] as unknown as { spring: Record<string, number> }).spring["bounce"] = -1;
    expect(failure(sheet).id).toBe("glow");
  });
  it('"dur": "sleek" throws', () => {
    const err = failure(withCard((c) => (c["dur"] = "sleek")));
    expect(err.id).toBe("card");
    expect(err.message).toMatch(/feel word/);
  });
  it("a feel word in any timing string throws", () => {
    for (const field of ["start", "ease", "delay"]) {
      expect(failure(withCard((c) => (c[field] = "Snappy"))).id).toBe("card");
    }
    const sheet = clone(specSheet);
    (sheet.beats[0]!.cues[1] as unknown as { spring: Record<string, unknown> }).spring["visualDuration"] = "calm";
    expect(failure(sheet).id).toBe("glow");
  });
  it("a feel word as a key throws, even nested", () => {
    expect(failure(withCard((c) => (c["whimsical"] = 1))).id).toBe("card");
    const sheet = clone(specSheet);
    (sheet.beats[0]!.cues[1] as unknown as { spring: Record<string, unknown> }).spring["sleekness"] = 1;
    expect(failure(sheet).id).toBe("glow");
  });
  it("beat timing is checked and names the beat", () => {
    for (const field of ["delay", "dur", "hold"]) {
      const sheet = clone(specSheet) as { beats: Record<string, unknown>[] };
      sheet.beats[0]![field] = -1;
      expect(failure(sheet).id).toBe("lift");
      sheet.beats[0]![field] = "sleek";
      expect(failure(sheet).id).toBe("lift");
    }
  });
  it("a sheet with no beats throws naming the scene: no clock can run it", () => {
    const e = failure({ scene: "prepare", beats: [] });
    expect(e.id).toBe("prepare");
    expect(e.message).toContain("at least one beat");
  });
  it("an unknown drive throws naming the beat", () => {
    const sheet = clone(specSheet) as { beats: Record<string, unknown>[] };
    sheet.beats[0]!["drive"] = "magic";
    expect(failure(sheet).id).toBe("lift");
  });
});

describe("parseCueSheet: a clock beat", () => {
  const cue = { id: "h.w", role: "static", start: 0, dur: 3600, ease: "linear", src: "test", motion: "m", rel: "none" };
  it("keeps clock: true on a time beat and on a step beat, and refuses it on an input or scroll beat or as a non-boolean", () => {
    const s = parseCueSheet({ scene: "h", beats: [{ id: "w", drive: "time", dur: 3600, hold: 0, clock: true, cues: [cue] }] });
    expect(s.beats[0]?.clock).toBe(true);
    const step = parseCueSheet({ scene: "h", beats: [{ id: "w", drive: "step", clock: true, cues: [cue] }] });
    expect(step.beats[0]?.clock).toBe(true);
    for (const drive of ["input", "scroll"]) {
      expect(() => parseCueSheet({ scene: "h", beats: [{ id: "w", drive, clock: true, cues: [cue] }] })).toThrow("only a time or step beat can be a clock");
    }
    expect(() => parseCueSheet({ scene: "h", beats: [{ id: "w", drive: "time", clock: 1, cues: [cue] }] })).toThrow("clock must be true or false");
  });
});

describe("cueTable", () => {
  it("has one row per cue, in start order, with the six columns", () => {
    const sheet = parseCueSheet(specSheet);
    const lines = cueTable(sheet).split("\n");
    expect(lines[0]).toBe("| Element | Role | Starts | Duration | Motion | Relationship |");
    expect(lines).toHaveLength(2 + 2);
    expect(lines[2]).toBe("| card | lead | 0s | 0.6s out4 | rise 12px | none |");
    expect(lines[3]).toBe("| glow | decoration | 0.08s | spring(0.25, 0.05) | fade | together with card |");
  });
  it("sorts by beat, then by start, whatever the order in the JSON", () => {
    const mk = (id: string, start: number) => ({ id, role: "support", start, dur: 0.1, ease: "linear", src: "brief", motion: "m", rel: "r" });
    const sheet = parseCueSheet({
      scene: "s",
      beats: [
        { id: "a", drive: "time", cues: [mk("late", 0.5), mk("early", 0.1)] },
        { id: "b", drive: "step", cues: [mk("next", 0)] },
      ],
    });
    const ids = cueTable(sheet).split("\n").slice(2).map((l) => l.split(" | ")[0]!.replace("| ", ""));
    expect(ids).toEqual(["early", "late", "next"]);
  });
  it("escapes a pipe inside a cell", () => {
    const sheet = parseCueSheet(withCard((c) => (c["motion"] = "a|b")));
    expect(cueTable(sheet)).toContain("a\\|b");
  });
});

describe("parseCueSheet: `after` (the beat a beat hangs off)", () => {
  const b = (id: string, extra: Record<string, unknown> = {}) => ({ id, drive: "step", cues: [], ...extra });
  it("keeps an `after` that names an earlier beat, and leaves it off the others", () => {
    const s = parseCueSheet({ scene: "h", beats: [b("a"), b("b"), b("s", { after: "a" })] });
    expect(s.beats.map((x) => x.after)).toEqual([undefined, undefined, "a"]);
  });
  it("refuses an `after` that is not a beat id, names a later beat or itself, or sits on the first beat", () => {
    expect(() => parseCueSheet({ scene: "h", beats: [b("a"), b("s", { after: 3 })] })).toThrow(CueSheetError);
    expect(() => parseCueSheet({ scene: "h", beats: [b("a"), b("s", { after: "z" })] })).toThrow("after names no earlier beat");
    expect(() => parseCueSheet({ scene: "h", beats: [b("a"), b("s", { after: "s" })] })).toThrow("after names no earlier beat");
    expect(() => parseCueSheet({ scene: "h", beats: [b("a", { after: "b" }), b("b")] })).toThrow("after names no earlier beat");
  });
  it("refuses two beats with one id", () => {
    expect(() => parseCueSheet({ scene: "h", beats: [b("a"), b("a")] })).toThrow("duplicate beat id");
  });
});

describe("parseCueSheet: a beat written after a side beat", () => {
  const b = (id: string, extra: Record<string, unknown> = {}) => ({ id, drive: "step", cues: [], ...extra });
  it("must say what it hangs off, so the line never moves onto a side stop without a word", () => {
    expect(() => parseCueSheet({ scene: "h", beats: [b("a"), b("b"), b("s", { after: "a" }), b("c")] })).toThrow("it follows a side beat");
    expect(parseCueSheet({ scene: "h", beats: [b("a"), b("b"), b("s", { after: "a" }), b("c", { after: "b" })] }).beats.length).toBe(4);
  });
});
