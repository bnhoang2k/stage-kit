import { describe, expect, it } from "vitest";
import { createScheduler } from "../../src/stage/scheduler.ts";
import type { Participant } from "../../src/types.ts";

const view = (id: string, cost: "heavy" | "light", priority = 0): Participant => ({ id, cost, priority, kind: "view" });
const actor = (id: string): Participant => ({ id, cost: "light", priority: 0, kind: "actor" });
const input = (visible: string[], far: string[] = [], hidden = false) => ({
  visible: new Set(visible),
  far: new Set(far),
  hidden,
  reduced: false,
});

describe("scheduler", () => {
  it("lets only the higher priority heavy view update", () => {
    const s = createScheduler({});
    s.register(view("a", "heavy", 1));
    s.register(view("b", "heavy", 5));
    expect(s.frame(input(["a", "b"]))).toEqual([
      { id: "a", mode: "hold", reason: "held" },
      { id: "b", mode: "update" },
    ]);
  });

  it("breaks equal priority by registration order", () => {
    const s = createScheduler({});
    s.register(view("a", "heavy", 2));
    s.register(view("b", "heavy", 2));
    expect(s.frame(input(["a", "b"])).map((d) => d.mode)).toEqual(["update", "hold"]);
  });

  it("breaks equal priority by the order the stage names, not registration", () => {
    const s = createScheduler({});
    s.register(view("b", "heavy", 2));
    s.register(view("a", "heavy", 2));
    s.register(actor("x"));
    const out = s.frame({ ...input(["a", "b"]), order: ["a", "b"] });
    // Named ids first, in the named order; the unnamed actor after them.
    expect(out.map((d) => d.id)).toEqual(["a", "b", "x"]);
    expect(out.map((d) => d.mode)).toEqual(["update", "hold", "hold"]);
  });

  it("allows Infinity maxHeavy", () => {
    const s = createScheduler({ maxHeavy: Infinity });
    s.register(view("a", "heavy"));
    s.register(view("b", "heavy"));
    expect(s.frame(input(["a", "b"])).map((d) => d.mode)).toEqual(["update", "update"]);
  });

  it("updates a light view beside a heavy one", () => {
    const s = createScheduler({});
    s.register(view("h", "heavy"));
    s.register(view("l", "light"));
    expect(s.frame(input(["h", "l"])).map((d) => d.mode)).toEqual(["update", "update"]);
  });

  it("uneven hold: track holds only when both conditions are true", () => {
    const s = createScheduler({
      holds: [{ when: [{ participant: "clip", state: "on" }, { flag: "quarter", is: true }], hold: ["track"] }],
    });
    s.register(view("track", "light"));
    s.register(actor("clip"));
    const track = () => s.frame(input(["track"])).find((d) => d.id === "track");
    s.setOn("clip", true);
    expect(track()).toEqual({ id: "track", mode: "update" });
    s.setFlag("quarter", true);
    expect(track()).toEqual({ id: "track", mode: "hold", reason: "held" });
    s.setOn("clip", false);
    expect(track()).toEqual({ id: "track", mode: "update" });
  });

  it("parks a far view", () => {
    const s = createScheduler({});
    s.register(view("a", "light"));
    expect(s.frame(input([], ["a"]))).toEqual([{ id: "a", mode: "park", reason: "offscreen" }]);
  });

  it("holds an unseen near view as offscreen", () => {
    const s = createScheduler({});
    s.register(view("a", "light"));
    expect(s.frame(input([]))).toEqual([{ id: "a", mode: "hold", reason: "offscreen" }]);
  });

  it("holds every participant with reason hidden, before far", () => {
    const s = createScheduler({});
    s.register(view("a", "light"));
    s.register(actor("f"));
    expect(s.frame(input(["a"], ["a"], true))).toEqual([
      { id: "a", mode: "hold", reason: "hidden" },
      { id: "f", mode: "hold", reason: "hidden" },
    ]);
  });

  it("skips visibility for actors; an off actor holds with no reason", () => {
    const s = createScheduler({});
    s.register(actor("f"));
    s.setOn("f", true);
    expect(s.frame(input([]))).toEqual([{ id: "f", mode: "update" }]);
    s.setOn("f", false);
    expect(s.frame(input([]))).toEqual([{ id: "f", mode: "hold" }]);
  });

  it("a never-set actor holds and reads off", () => {
    const s = createScheduler({ holds: [{ when: [{ participant: "f", state: "off" }], hold: ["a"] }] });
    s.register(actor("f"));
    s.register(view("a", "light"));
    expect(s.frame(input(["a"]))).toEqual([
      { id: "f", mode: "hold" },
      { id: "a", mode: "hold", reason: "held" },
    ]);
  });

  it("does not count a declared-held heavy view against the cap", () => {
    const s = createScheduler({ holds: [{ when: [{ flag: "f", is: true }], hold: ["a"] }] });
    s.register(view("a", "heavy", 9));
    s.register(view("b", "heavy", 1));
    s.setFlag("f", true);
    expect(s.frame(input(["a", "b"])).map((d) => d.mode)).toEqual(["hold", "update"]);
  });

  it("reads unregistered participant as off and unknown flag as false", () => {
    const s = createScheduler({
      holds: [{ when: [{ participant: "ghost", state: "off" }, { flag: "nope", is: false }], hold: ["a"] }],
    });
    s.register(view("a", "light"));
    expect(s.frame(input(["a"]))[0]).toEqual({ id: "a", mode: "hold", reason: "held" });
  });

  it("reads setOn state independent of the decision", () => {
    const s = createScheduler({ holds: [{ when: [{ participant: "v", state: "on" }], hold: ["a"] }] });
    s.register(view("a", "light"));
    s.register(view("v", "light"));
    s.setOn("v", true);
    // v is offscreen (held) yet still reads "on"
    expect(s.frame(input(["a"])).find((d) => d.id === "a")).toEqual({ id: "a", mode: "hold", reason: "held" });
  });

  it("releases a hold when the participant it waits on is unregistered", () => {
    const s = createScheduler({ holds: [{ when: [{ participant: "clip", state: "on" }], hold: ["track"] }] });
    s.register(view("track", "light"));
    s.register(actor("clip"));
    s.setOn("clip", true);
    expect(s.frame(input(["track"])).find((d) => d.id === "track")).toEqual({ id: "track", mode: "hold", reason: "held" });
    s.unregister("clip");
    expect(s.frame(input(["track"]))).toEqual([{ id: "track", mode: "update" }]);
  });

  it("tells its listeners when a participant goes, and not for an id it never had", () => {
    const s = createScheduler({ maxHeavy: 1 });
    s.register(view("a", "heavy", 9));
    s.register(view("b", "heavy", 1));
    let calls = 0;
    s.onChange?.(() => calls++);
    s.unregister("a"); // b may update now, so a sleeping stage must hear of it
    expect(calls).toBe(1);
    s.unregister("a");
    s.unregister("ghost");
    expect(calls).toBe(1);
  });

  it("reads a never-registered participant as off even after setOn true", () => {
    const s = createScheduler({ holds: [{ when: [{ participant: "ghost", state: "on" }], hold: ["track"] }] });
    s.register(view("track", "light"));
    s.setOn("ghost", true);
    expect(s.frame(input(["track"]))).toEqual([{ id: "track", mode: "update" }]);
  });

  it("starts a re-registered actor off", () => {
    const s = createScheduler({});
    s.register(actor("a"));
    s.setOn("a", true);
    s.unregister("a");
    s.register(actor("a"));
    expect(s.frame(input([]))).toEqual([{ id: "a", mode: "hold" }]);
  });

  it("admits follows an admission rule", () => {
    const s = createScheduler({
      admissions: [{ kind: "build", when: [{ flag: "busy", is: true }], deny: ["x"] }],
    });
    expect(s.admits("build", "x")).toBe(true);
    s.setFlag("busy", true);
    expect(s.admits("build", "x")).toBe(false);
    expect(s.admits("build", "y")).toBe(true);
    expect(s.admits("engine", "x")).toBe(true);
  });

  it("throws on empty when and duplicate id; unregister of unknown is a no-op", () => {
    expect(() => createScheduler({ holds: [{ when: [], hold: ["a"] }] })).toThrow();
    expect(() => createScheduler({ admissions: [{ kind: "build", when: [], deny: ["a"] }] })).toThrow();
    const s = createScheduler({});
    s.register(view("a", "light"));
    expect(() => s.register(view("a", "light"))).toThrow();
    expect(() => s.unregister("zzz")).not.toThrow();
    s.unregister("a");
    expect(s.frame(input([]))).toEqual([]);
  });

  it("inspect reports the rules and the live inputs as a copy", () => {
    const holds = [{ when: [{ flag: "freeze", is: true }], hold: ["a"] }];
    const s = createScheduler({ maxHeavy: 2, holds });
    s.register(view("a", "heavy"));
    s.register(actor("clip"));
    s.setFlag("freeze", true);
    s.setOn("clip", true);
    const snap = s.inspect();
    expect(snap).toEqual({
      maxHeavy: 2,
      holds,
      admissions: [],
      flags: { freeze: true },
      participants: [
        { id: "a", cost: "heavy", kind: "view", on: false },
        { id: "clip", cost: "light", kind: "actor", on: true },
      ],
    });
    // A copy: changing it changes nothing in the scheduler.
    snap.holds[0]!.hold.push("zzz");
    snap.flags["freeze"] = false;
    expect(s.inspect().holds[0]!.hold).toEqual(["a"]);
    expect(s.inspect().flags["freeze"]).toBe(true);
  });
});

describe("isHeld", () => {
  it("names an id while every condition of a hold naming it is true, and not otherwise", () => {
    const s = createScheduler({ holds: [{ when: [{ flag: "film", is: true }], hold: ["hand"] }] });
    expect(s.isHeld("hand")).toBe(false);
    s.setFlag("film", true);
    expect(s.isHeld("hand")).toBe(true);
    expect(s.isHeld("other")).toBe(false);
  });
});
