import { execFile, execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { openPage } from "../../src/checks/harness.ts";
import type { PageHandle } from "../../src/checks/harness.ts";
import { seekMoments } from "../../src/checks/seek-twice.ts";
import { readState } from "../../src/checks/check.ts";
import type { GateCtx, GateState } from "../../src/checks/check.ts";
import { PUMP, play } from "./pump.ts";
import { ROOT, openReady, serveRepo } from "./rig.ts";

const server = serveRepo();

const PAGE = "/test/pages/fixtures/seek.html";
const VIEWPORT = { width: 1280, height: 720 };

type InputEvent = { t: number; view: string; e: { kind: string; x: number; y: number; id: number } } | { t: number; kind: string; owner: string } | { t: number; kind: "scroll"; y: number } | { t: number; kind: "flag"; name: string; v: boolean };
type View = { id: string; beat: number; p: number[]; box: { x: number; y: number; w: number; h: number } | null; mode: string };
type State = { t: number; views: View[]; actors: { id: string; on: boolean; allowed: boolean }[]; hygiene: unknown[] } & Record<string, unknown>;
type SeekState = { values: Record<string, number>; events: Record<string, number>; units: Record<string, string>; objects: Record<string, { box: number[]; moves: string[] }> };

const open = (query: string, initScripts: string[] = []): Promise<PageHandle> =>
  openReady(`${server.url}${PAGE}?${query}`, { ready: "window.__fx !== undefined", viewport: VIEWPORT, initScripts });

/** A log with a pointer move, a pointer leave and a back of the live view's beat clock: every kind a page feeds the stage but scroll. */
const LOG: InputEvent[] = [
  { t: 1.5, view: "live", e: { kind: "move", x: 120, y: 80, id: 1 } },
  { t: 2.0, kind: "back", owner: "live" },
  { t: 3.0, view: "live", e: { kind: "move", x: 300, y: 200, id: 1 } },
];

const hash = (h: PageHandle): Promise<string> => h.page.evaluate("window.__fx.hash()");

describe("seek", () => {
  it("seek-twice: the same seek and log in two fresh pages give identical pixels and identical state", async () => {
    const out: { hash: string; state: State; renders: number }[] = [];
    for (let i = 0; i < 2; i++) {
      const h = await open("stage-test&headless");
      try {
        // The two pages ran a different number of live frames before the seek. The seek must not show it.
        await h.page.waitForTimeout(150 * (i + 1));
        await h.stage("seek", 4200);
        await h.stage("input", LOG);
        await h.stage("seek", 4200);
        out.push({ hash: await hash(h), state: await h.stage<State>("state"), renders: await h.page.evaluate("window.__fx.log.renders") });
      } finally {
        await h.close();
      }
    }
    expect(out[0]!.hash).toBe(out[1]!.hash);
    const strip = (s: State): unknown => ({ ...s, bloomRuns: 0 });
    expect(strip(out[0]!.state)).toEqual(strip(out[1]!.state));
    // The seek is not a no-op: the log's `back` ran, so the live view is at beat 0 and the page clock is at 4.2 s.
    expect(out[0]!.state.views[0]!.beat).toBe(0);
    expect(out[0]!.state.t).toBeCloseTo(4.2, 9);
  });

  it("player hooks: a seek's reset puts the player's own time back, and its fixed steps sum to the seek's time", async () => {
    const h = await open("stage-test&headless");
    try {
      await h.page.waitForTimeout(200);
      const live = await h.page.evaluate("({ ...window.__fx.hooked, t: window.__stage.state().t })");
      // live frames stepped it: its own time is the page clock's (the film player is never held on this page)
      expect((live as { steps: number }).steps).toBeGreaterThan(0);
      expect((live as { t: number }).t).toBeGreaterThan(0);
      await h.stage("seek", 2000);
      const after = (await h.page.evaluate("({ ...window.__fx.hooked })")) as { t: number; steps: number; resets: number };
      expect(after.resets).toBe(1);
      expect(after.steps).toBe(120);
      expect(after.t).toBeCloseTo(2, 9);
    } finally {
      await h.close();
    }
  });

  it("Stage.replaying is true in every step a seek replays, through a hold at the pending barrier, and false in live play and after it", async () => {
    const h = await open("stage-test&headless");
    try {
      await h.page.waitForTimeout(200);
      const live = (await h.page.evaluate("({ ...window.__fx.hooked, now: window.__fx.stage.replaying })")) as { replayed: number; live: number; now: boolean };
      expect(live.live).toBeGreaterThan(0);
      expect(live.replayed).toBe(0);
      expect(live.now).toBe(false);
      // work pending for 300 ms holds the seek at the barrier: a timer that fires inside the hold reads the flag
      const held = (await h.page.evaluate(`(async () => {
        const st = window.__fx.stage;
        st.pending(new Promise((r) => setTimeout(r, 300)), "test hold");
        const done = st.seek(2000);
        const inHold = await new Promise((r) => setTimeout(() => r(st.replaying), 100));
        await done;
        return { inHold, after: st.replaying, hooked: { ...window.__fx.hooked } };
      })()`)) as { inHold: boolean; after: boolean; hooked: { steps: number; replayed: number; live: number } };
      expect(held.inHold, "Stage.replaying inside a hold at the pending barrier").toBe(true);
      expect(held.after, "Stage.replaying after the seek drew").toBe(false);
      expect(held.hooked.steps).toBe(120);
      expect(held.hooked.replayed, "steps the seek replayed with Stage.replaying true").toBe(120);
      expect(held.hooked.live).toBe(0);
    } finally {
      await h.close();
    }
  });

  it("page-seek: the page's content after seek(t) equals the content after live play to t", async () => {
    const live = await open("stage-test&headless");
    let now: { t: number; c: { opacity: string; text: string } };
    try {
      now = await live.page.evaluate(
        () =>
          new Promise<{ t: number; c: { opacity: string; text: string } }>((resolve) => {
            const w = window as unknown as { __stage: { state(): { t: number } }; __fx: { content(): { opacity: string; text: string } } };
            const tick = (): void => {
              const t = w.__stage.state().t;
              // The stage's loop is registered first, so its frame has finished when this runs: the caption and `t` are of one frame.
              if (t >= 3) resolve({ t, c: w.__fx.content() });
              else requestAnimationFrame(tick); // motion-kit:not-motion
            };
            requestAnimationFrame(tick); // motion-kit:not-motion
          }),
      );
    } finally {
      await live.close();
    }
    const seeked = await open("stage-test&headless");
    try {
      await seeked.stage("seek", now.t * 1000);
      const c = await seeked.page.evaluate<{ opacity: string; text: string }>("window.__fx.content()");
      expect(c.text).toBe(now.c.text);
      expect(Math.abs(Number(c.opacity) - Number(now.c.opacity))).toBeLessThan(1e-6);
      // The film runs 20 s, so the caption at about 3 s is not 0 equals 0.
      expect(now.c.text).toBe("shown");
      expect(Number(now.c.opacity)).toBeGreaterThan(0.1);
    } finally {
      await seeked.close();
    }
  });

  it("scrub-symmetry: forward to 2 s, then back() drained to 0, equals a fresh frame at 0", async () => {
    const h = await open("stage-test&headless&still&bypass");
    try {
      await h.stage("seek", 0);
      await h.page.evaluate("window.__fx.snap('zero')");
      // At 2 s the reveal is done. `back` at 2 s drains it at 2.4 times its speed, which takes 1 / 2.4 s; the seek ends at 2.5 s.
      await h.stage("seek", 2000);
      await h.page.evaluate("window.__fx.snap('forward')");
      await h.stage("input", [{ t: 2.0, kind: "back", owner: "live" }]);
      await h.stage("seek", 2500);
      await h.page.evaluate("window.__fx.snap('back')");
      const forward = await h.page.evaluate<number>("window.__fx.maxDiff('zero', 'forward')");
      const back = await h.page.evaluate<number>("window.__fx.maxDiff('zero', 'back')");
      // The forward frame differs from frame 0, so the test can fail; the way back lands on frame 0 within 1/255 of a channel.
      expect(forward).toBeGreaterThan(8);
      expect(back).toBeLessThanOrEqual(1);
      const s = await h.stage<State>("state");
      expect(s.views[0]!.p).toEqual([1, 0, 0]);
    } finally {
      await h.close();
    }
  });

  it("seek does not live through the time it covers: seek(20000) updates on every step and draws exactly one frame", async () => {
    const h = await open("stage-test&headless");
    try {
      const r = await h.page.evaluate(() => {
        const w = window as unknown as { __stage: { seek(ms: number): void }; __fx: { log: { updates: number; renders: number } } };
        w.__stage.seek(0); // warm up the first draw, so its one-time cost is not in the measure
        const before = { u: w.__fx.log.updates, r: w.__fx.log.renders };
        const t0 = performance.now(); // not motion: this times the test
        w.__stage.seek(20000);
        const ms = performance.now() - t0; // not motion
        return { ms, updates: w.__fx.log.updates - before.u, renders: w.__fx.log.renders - before.r };
      });
      // A guard against a hang only: how long 1,200 updates take is the machine's speed. The two counts are the proof.
      expect(r.ms).toBeLessThan(10_000);
      expect(r.renders).toBe(1);
      // The scene still updated on every step: 20 s is 1200 whole steps of 1/60 s.
      expect(r.updates).toBe(1200);
    } finally {
      await h.close();
    }
  });

  it("a seek resets scene state: a pointer move that is not in the log leaves no mark", async () => {
    const fresh = await open("stage-test&headless&still&bypass");
    const moved = await open("stage-test&headless&still&bypass");
    try {
      // Both pages replay the same, empty log: a page's own live log is not empty when a frame stalled (a "gap" input).
      await fresh.stage("input", []);
      await fresh.stage("seek", 3000);
      // The pointer moves live, so the scene's dot shows. The log is then emptied, so the replay has no move: the dot must go.
      await moved.page.mouse.move(100, 100);
      await moved.page.mouse.move(160, 120);
      await moved.page.waitForTimeout(100);
      await moved.stage("input", []);
      await moved.stage("seek", 3000);
      expect(await hash(moved)).toBe(await hash(fresh));
      const strip = (s: State): unknown => ({ ...s, bloomRuns: 0 });
      expect(strip(await moved.stage<State>("state"))).toEqual(strip(await fresh.stage<State>("state")));
    } finally {
      await fresh.close();
      await moved.close();
    }
  });

  // A seek starts from the memory of a page that ran no frame. The view is far below the window: a used page that had scrolled to it still
  // remembered it as drawn, so its clock took the seek's first step while a fresh page's did not.
  it("a page scrolled to a view and seeked reads the same as a fresh page seeked: no frame memory survives", async () => {
    const fresh = await open("stage-test&headless&still&bypass");
    const used = await open("stage-test&headless&still&bypass");
    const down = "document.body.style.paddingTop = '3000px'";
    try {
      for (const h of [fresh, used]) await h.page.evaluate(down);
      await used.page.evaluate("document.getElementById('live').scrollIntoView()");
      await used.page.waitForTimeout(400);
      expect((await used.stage<State>("state")).views[0]!.box, "the used page drew the view").not.toBeNull();
      const p: number[][] = [];
      for (const h of [fresh, used]) {
        await h.stage("input", []);
        await h.stage("seek", 100);
        p.push((await h.stage<State>("state")).views[0]!.p);
      }
      expect(p[1]).toEqual(p[0]);
    } finally {
      await fresh.close();
      await used.close();
    }
  });

  it("the loaded log stays apart from the replayed record: input(LOG); seek(2000); seek(4200) still replays the 3.0 s event", async () => {
    const h = await open("stage-test&headless");
    try {
      /** The times of the log's events. The page plays until the first seek, and on a busy machine it notes a slow frame ("gap") of its own. */
      const times = async (): Promise<number[]> => (await h.stage<InputEvent[]>("log")).filter((e) => !("kind" in e && e.kind === "gap")).map((e) => e.t);
      await h.stage("input", LOG);
      await h.stage("seek", 2000);
      // The 2.0 s event starts no step before 2000 ms ends, so that seek does not replay it.
      expect(await times()).toEqual([1.5]);
      await h.stage("seek", 4200);
      expect(await times()).toEqual([1.5, 2.0, 3.0]);
    } finally {
      await h.close();
    }
  });

  it("Stage.ready resolves for a made view and a player at once, and for a view registered later once its async create settles", async () => {
    const h = await open("headless&still");
    try {
      const r = await h.page.evaluate<{ before: string[]; registered: string[]; after: string[] }>(`(async () => {
        const fx = window.__fx;
        const out = [];
        const mark = (id) => fx.stage.ready(id).then(() => out.push(id + "@" + Math.round(performance.now() - t0)));
        const t0 = performance.now();
        await Promise.all([mark("live"), mark("film")]);
        mark("late");
        await new Promise((r) => setTimeout(r, 100));
        const before = out.slice();
        fx.later("late");
        await new Promise((r) => setTimeout(r, 100));
        const registered = out.slice();
        fx.land("late");
        await new Promise((r) => setTimeout(r, 100));
        return { before, registered, after: out.slice() };
      })()`);
      const ids = (xs: string[]) => xs.map((x) => x.split("@")[0]);
      expect(ids(r.before).sort()).toEqual(["film", "live"]);
      // registered, its create still pending: not ready yet
      expect(ids(r.registered)).not.toContain("late");
      expect(ids(r.after)).toContain("late");
    } finally {
      await h.close();
    }
  });

  it("Stage.ready resolves for a page player registered after the call, once it is registered and not before", async () => {
    const h = await open("headless&still");
    try {
      const r = await h.page.evaluate<{ before: string[]; after: string[] }>(`(async () => {
        const fx = window.__fx;
        const out = [];
        fx.stage.ready("tape").then(() => out.push("tape"));
        await new Promise((r) => setTimeout(r, 100));
        const before = out.slice();
        fx.laterPlayer("tape");
        await new Promise((r) => setTimeout(r, 50));
        return { before, after: out.slice() };
      })()`);
      expect(r.before).toEqual([]);
      expect(r.after).toEqual(["tape"]);
    } finally {
      await h.close();
    }
  });

  it("Stage.seek and Stage.seekScene work without ?stage-test", async () => {
    const h = await open("headless&still");
    try {
      expect(await h.page.evaluate("window.__stage")).toBeUndefined();
      await h.page.evaluate("window.__fx.stage.seek(1000)");
      const c = await h.page.evaluate<{ opacity: string }>("window.__fx.content()");
      expect(Number(c.opacity)).toBeCloseTo(0.05, 9);
      await h.page.evaluate("window.__fx.stage.seekScene('live', 1, 0.5)");
      expect(await h.page.evaluate<number>("window.__fx.log.renders")).toBeGreaterThan(1);
    } finally {
      await h.close();
    }
  });

  it("seekScene puts one view at a beat and a time, and the stage then holds still", async () => {
    const h = await open("stage-test&headless&still");
    try {
      await h.stage("seekScene", "live", 1, 0.5);
      const s = await h.stage<State>("state");
      expect(s.views[0]!.beat).toBe(1);
      expect(s.views[0]!.p[0]).toBe(1);
      expect(s.views[0]!.p[1]).toBeCloseTo(0.5, 9);
      await h.page.waitForTimeout(100);
      expect((await h.stage<State>("state")).t).toBe(s.t);
    } finally {
      await h.close();
    }
  });

  it("a page's own inputs after a seek halted it are not logged, so the next seek does not replay them", async () => {
    const h = await open("stage-test&headless");
    type Ev = { kind?: string; name?: string; value?: string; v?: boolean };
    const own = async (): Promise<Ev[]> => (await h.stage<Ev[]>("log")).filter((e) => e.name === "own" || e.name === "own-flag");
    try {
      // Live play: a value the page sets is its input, logged.
      await h.page.evaluate("window.__fx.stage.setValue('own', 'live')");
      expect((await own()).map((e) => e.value)).toEqual(["live"]);
      await h.stage("seek", 2000);
      expect((await own()).map((e) => e.value), "the replay records the live value").toEqual(["live"]);
      // The seek halted the page: what its code sets now (an observer, a scroll heard after the replay) is not live play's input.
      await h.page.evaluate("window.__fx.stage.setValue('own', 'after'); window.__fx.stage.setFlag('own-flag', true)");
      expect((await own()).map((e) => e.value ?? e.v), "nothing logged after the seek").toEqual(["live"]);
      await h.stage("seek", 2000);
      expect((await own()).map((e) => e.value ?? e.v), "the next seek replays live play's inputs only").toEqual(["live"]);
    } finally {
      await h.close();
    }
  });

  it("a page's own set after a seek is not applied: the moment is the replay's", async () => {
    const h = await open("stage-test&headless");
    try {
      type Fx = { __fx: { stage: { setValue(n: string, v: string): void; value(n: string): string | undefined; setFlag(n: string, v: boolean): void; onFlag(n: string, fn: (v: boolean) => void): () => void; onValue(n: string, fn: (v: string | undefined) => void): () => void } } };
      await h.page.evaluate(() => {
        const st = (window as unknown as Fx).__fx.stage;
        st.setValue("own", "live");
        // a listener's own response to the stage (derived) still applies in a replay: the replay makes it again
        st.onValue("own", (v) => st.setValue("own-echo", `echo ${v ?? ""}`));
      });
      await h.stage("seek", 2000);
      const after = await h.page.evaluate(() => {
        const st = (window as unknown as Fx).__fx.stage;
        st.setValue("own", "after"); // an observer heard after the seek
        return { own: st.value("own"), echo: st.value("own-echo") };
      });
      expect(after, "the seek's moment stands").toEqual({ own: "live", echo: "echo live" });
    } finally {
      await h.close();
    }
  });

  it("a page's own flag set after a seek is not applied either: the moment is the replay's", async () => {
    // the flag half of the rule of the test above (setPageFlag's guard): an observer's flag heard after the seek, such as a section's near or in-view flag
    const h = await open("stage-test&headless");
    try {
      type Fx = { __fx: { stage: { setValue(n: string, v: string): void; value(n: string): string | undefined; setFlag(n: string, v: boolean): void; onFlag(n: string, fn: (v: boolean) => void): () => void } } };
      await h.page.evaluate(() => {
        const st = (window as unknown as Fx).__fx.stage;
        // the flag's listener echoes it into a value, so the test reads what the stage applied (a listener's set is derived: it applies)
        st.onFlag("own-flag", (v) => st.setValue("own-flag-echo", String(v)));
        st.setFlag("own-flag", true);
      });
      await h.stage("seek", 2000);
      const after = await h.page.evaluate(() => {
        const st = (window as unknown as Fx).__fx.stage;
        st.setFlag("own-flag", false); // an observer heard after the seek
        return st.value("own-flag-echo");
      });
      expect(after, "the seek's moment stands: the replay set the flag, the page's own set after it is dropped").toBe("true");
    } finally {
      await h.close();
    }
  });

  it("a flag's listener hears each change: the page's set, a seek's put-back, the replayed set", async () => {
    const h = await open("stage-test&headless");
    try {
      type Fx = { __fx: { stage: { setFlag(n: string, v: boolean): void; onFlag(n: string, fn: (v: boolean) => void): () => void } }; __heard: boolean[] };
      await h.page.evaluate(() => {
        const w = window as unknown as Fx;
        w.__heard = [];
        w.__fx.stage.onFlag("heard-flag", (v) => void w.__heard.push(v));
        w.__fx.stage.setFlag("heard-flag", true);
      });
      await h.stage("seek", 4000);
      expect(await h.page.evaluate(() => (window as unknown as Fx).__heard)).toEqual([true, false, true]);
    } finally {
      await h.close();
    }
  });

  it("records pointer events under ?stage-test and clears the log on a seek", async () => {
    // The page's frames come from the test: a frame that a busy machine draws late would put a `gap` of its own in the log.
    const h = await open("stage-test&headless", [PUMP]);
    try {
      await play(h, 0.1);
      await h.page.mouse.move(100, 100);
      await h.page.mouse.move(150, 120);
      const log = await h.stage<{ view?: string }[]>("log");
      expect(log.filter((e) => e.view === "live").length).toBeGreaterThanOrEqual(1);
      // A seek clears the log and rebuilds it from the events it replays. The events came at 100 ms, after the 10 ms it goes to, so none are replayed.
      await h.stage("seek", 10);
      expect(await h.stage<unknown[]>("log")).toEqual([]);
    } finally {
      await h.close();
    }
  });
});

// ---- page CSS on the page clock ----

const FLAG_PAGE = "/test/pages/fixtures/flag-open.html";
/** The open of the section at 0.5 s, on a step boundary. */
const OPEN: InputEvent[] = [{ t: 0.5, kind: "flag", name: "open", v: true }];
type FlagView = View & { cut: { opacity: number } | null; drawn: boolean };

const openFlag = (query: string, initScripts: string[] = []): Promise<PageHandle> =>
  openReady(`${server.url}${FLAG_PAGE}?${query}`, { ready: "window.__fx !== undefined", viewport: VIEWPORT, initScripts });

const opacityOf = (h: PageHandle): Promise<string> => h.page.evaluate("window.__fx.opacity()");
const flagView = async (h: PageHandle): Promise<FlagView> => (await h.stage<State>("state")).views[0] as FlagView;

describe("a stall: the gap the page clock's cap cut off (PlayerHooks.step's gapMs)", () => {
  type Hooked = { t: number; gap: number; steps: number };
  /** One live frame `ms` long: the main thread is busy inside a frame callback. Returns the page time then: the next frame, the long one,
   *  starts there, so its gap is logged at that time. (A loaded machine stalls on its own too; the tests look at this frame's gap.) */
  const stall = (h: PageHandle, ms: number): Promise<number> =>
    h.page.evaluate(
      (ms) =>
        new Promise<number>((r) =>
          requestAnimationFrame(() => {
            const t = (window as unknown as { __stage: { state(): { t: number } } }).__stage.state().t;
            const end = performance.now() + ms;
            while (performance.now() < end);
            r(t);
          }),
        ),
      ms,
    );
  /** the logged gap of the frame that starts at page time `t`, ms (0: none) */
  const gapAt = async (h: PageHandle, t: number): Promise<number> => (await gaps(h)).filter((e) => Math.abs(e.t - t) < 1e-9).reduce((s, e) => s + e.ms, 0);
  const gaps = async (h: PageHandle): Promise<{ t: number; ms: number }[]> =>
    ((await h.stage<{ t: number; kind?: string; ms?: number }[]>("log")) ?? []).filter((e) => e.kind === "gap").map((e) => ({ t: e.t, ms: e.ms as number }));
  const hooked = (h: PageHandle): Promise<Hooked> => h.page.evaluate("({ ...window.__fx.hooked })");

  it("a live frame longer than MAX_DT passes its cut-off to the players and logs it as a gap at the page time it started", async () => {
    const h = await open("stage-test&headless");
    try {
      await h.page.waitForTimeout(200);
      const at = await stall(h, 600);
      await h.page.waitForTimeout(200);
      // One task for both: between two reads a busy machine's own slow frame can log a gap more.
      const { heard, log } = await h.page.evaluate<{ heard: number; log: { kind?: string; ms?: number }[] }>("({ heard: window.__fx.hooked.gap, log: window.__stage.log() })");
      expect(await gapAt(h, at), "the cut-off of the 600 ms frame, less the 50 ms the page clock took").toBeGreaterThan(400);
      const sum = log.reduce((s, e) => s + (e.kind === "gap" ? (e.ms as number) : 0), 0);
      expect(heard, "the player heard every logged gap").toBeCloseTo(sum, 6);
    } finally {
      await h.close();
    }
  });

  it("a seek with the live run's log lands the player where live play had it, gap included; with no gap logged it adds none", async () => {
    const h = await open("stage-test&headless");
    try {
      await h.page.waitForTimeout(200);
      await stall(h, 600);
      await h.page.waitForTimeout(300);
      // one task: the page time and the player's own time (t + gap) at the same moment
      const at = (await h.page.evaluate("({ t: window.__stage.state().t, own: window.__fx.hooked.t + window.__fx.hooked.gap / 1000, gap: window.__fx.hooked.gap })")) as { t: number; own: number; gap: number };
      expect(at.gap).toBeGreaterThan(400);
      // the seek replays the log recorded live
      await h.stage("seek", at.t * 1000);
      const after = await hooked(h);
      expect(after.t).toBeCloseTo(at.t, 6);
      expect(after.gap, "the seek replayed the logged gap").toBeCloseTo(at.gap, 6);
      expect(after.t + after.gap / 1000, "the player's own time after the seek is live play's").toBeCloseTo(at.own, 6);
      // a seek's own steps give no gap: with an empty log, none
      await h.stage("input", []);
      await h.stage("seek", at.t * 1000);
      expect((await hooked(h)).gap).toBe(0);
    } finally {
      await h.close();
    }
  });

  it("no gap after a hidden tab, a held page clock or a lost context: each frame back spans a pause, not a stall", async () => {
    // hidden: the tab hides, the thread is busy 600 ms, the tab shows again; the next frame is 600 ms long
    const hidden = await open("stage-test&headless");
    try {
      await hidden.page.waitForTimeout(200);
      const at = await hidden.page.evaluate(() => {
        const t = (window as unknown as { __stage: { state(): { t: number } } }).__stage.state().t;
        Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
        document.dispatchEvent(new Event("visibilitychange"));
        const end = performance.now() + 600;
        while (performance.now() < end);
        delete (document as unknown as { hidden?: boolean }).hidden;
        document.dispatchEvent(new Event("visibilitychange"));
        return t;
      });
      await hidden.page.waitForTimeout(300);
      expect(await gapAt(hidden, at), "hidden").toBe(0);
    } finally {
      await hidden.close();
    }
    // held: under the hold hook, pending work holds the live clock; the thread is busy 600 ms inside the hold
    const held = await open("stage-test&headless");
    try {
      await held.page.waitForTimeout(200);
      await held.stage("hold", true);
      const at = await held.page.evaluate(async () => {
        const st = (window as unknown as { __fx: { stage: { pending(p: Promise<unknown>, l?: string): void } } }).__fx.stage;
        let done!: () => void;
        st.pending(new Promise<void>((r) => (done = r)), "test stall");
        // two frames: the stage's loop has held at least one (its callback runs before this one each frame)
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        const end = performance.now() + 600;
        while (performance.now() < end);
        done();
        return (window as unknown as { __stage: { state(): { t: number } } }).__stage.state().t;
      });
      await held.page.waitForTimeout(300);
      // the first frame after the hold steps 0 and starts where the hold left the clock
      expect(await gapAt(held, at), "held").toBe(0);
    } finally {
      await held.close();
    }
    // lost: the context is lost for 600 ms, then restored
    const lost = await open("stage-test&headless");
    try {
      await lost.page.waitForTimeout(200);
      const at = await lost.page.evaluate(async () => {
        const t0 = (window as unknown as { __stage: { state(): { t: number } } }).__stage.state().t;
        const canvas = (window as unknown as { __fx: { stage: { renderer: { domElement: HTMLCanvasElement } } } }).__fx.stage.renderer.domElement;
        const ext = canvas.getContext("webgl2")?.getExtension("WEBGL_lose_context");
        if (!ext) throw new Error("WEBGL_lose_context is missing");
        await new Promise<void>((r) => {
          canvas.addEventListener("webglcontextlost", () => r(), { once: true });
          ext.loseContext();
        });
        await new Promise((r) => setTimeout(r, 600));
        await new Promise<void>((r) => {
          canvas.addEventListener("webglcontextrestored", () => r(), { once: true });
          ext.restoreContext();
        });
        const t1 = (window as unknown as { __stage: { state(): { t: number } } }).__stage.state().t;
        return { t0, t1 };
      });
      await lost.page.waitForTimeout(300);
      expect((await hooked(lost)).steps, "the player steps again after the restore").toBeGreaterThan(0);
      // the frame after the restore spans the 600 ms loss; it starts between the two readings (a frame may land before the loss event or
      // the restore's listener): no gap of the loss's size there
      const span = (await gaps(lost)).filter((e) => e.t >= at.t0 - 1e-9 && e.t <= at.t1 + 1e-9 && e.ms >= 400);
      expect(span, "lost").toEqual([]);
    } finally {
      await lost.close();
    }
  });
});

describe("page CSS on the page clock", () => {
  it("a seek lands a flag-opened transition where live play had it", async () => {
    let seeked = Number.NaN;
    const h = await openFlag("stage-test&headless");
    try {
      await h.stage("input", OPEN);
      await h.stage("seek", 3000);
      expect(await opacityOf(h)).toBe("1");
      expect((await flagView(h)).cut?.opacity).toBe(1);
      // The floor's root is the one clocked element; the cue-owned root is not.
      expect(await h.stage<unknown[]>("clocked")).toHaveLength(1);
      expect(await h.page.evaluate<number>("window.__fx.lit()")).toBeGreaterThan(0);
      await h.stage("seek", 1500);
      seeked = Number(await opacityOf(h));
    } finally {
      await h.close();
    }
    // The live run: the stage's own loop, stepped 1/60 s a frame by the test clock; the open is fed live at 0.5 s.
    const live = await openFlag("stage-test&headless", [PUMP]);
    try {
      const r = await live.page.evaluate(() => {
        const w = window as unknown as { __pump(ms: number): void; __stage: { feed(e: unknown[]): void; state(): { t: number } }; __fx: { opacity(): string } };
        for (let k = 0; k <= 30; k++) w.__pump((k * 1000) / 60);
        const at = w.__stage.state().t;
        w.__stage.feed([{ t: 0, kind: "flag", name: "open", v: true }]);
        for (let k = 31; k <= 90; k++) w.__pump((k * 1000) / 60);
        return { at, t: w.__stage.state().t, opacity: Number(w.__fx.opacity()) };
      });
      expect(r.at).toBeCloseTo(0.5, 9);
      expect(r.t).toBeCloseTo(1.5, 9);
      // Mid-fade, so equal is not 0 equals 0 nor 1 equals 1.
      expect(r.opacity).toBeGreaterThan(0.05);
      expect(r.opacity).toBeLessThan(0.95);
      expect(Math.abs(seeked - r.opacity)).toBeLessThan(1e-6);
    } finally {
      await live.close();
    }
  });

  // The gate's live play runs under the `hold` hook in the same whole steps a seek runs, whatever the screen: 144 Hz frames, and frames of uneven
  // length. Before, live play cut time by the frame and a seek by 1/60 s, so an input landed up to a step apart in the two.
  for (const [name, gaps] of [["144 Hz", [1000 / 144]], ["uneven", [7, 23, 16, 31, 9, 44, 12]]] as const) {
    it(`live play under hold on ${name} frames lands exactly where a seek of its own log lands`, async () => {
      const live = await openReady(`${server.url}${PAGE}?stage-test&headless&still`, { ready: "window.__fx !== undefined", viewport: VIEWPORT, initScripts: [PUMP] });
      const fresh = await open("stage-test&headless&still");
      try {
        const r = await live.page.evaluate((ms) => {
          type W = { __pump(ms: number): void; __stage: { hold(on: boolean): void; feed(e: unknown[]): void; log(): unknown[]; state(): { t: number; views: { beat: number; p: number[] }[] } } };
          const w = window as unknown as W;
          w.__stage.hold(true);
          let at = 0;
          let pressed = Infinity;
          // the reveal beat plays and holds, the press beat waits: press there, and stop a quarter second into it
          for (let k = 0; w.__stage.state().t < Math.min(pressed + 0.25, 10); k++) {
            w.__pump(at);
            at += ms[k % ms.length] as number;
            if (pressed === Infinity && w.__stage.state().views[0]!.beat === 2) {
              w.__stage.feed([{ t: 0, kind: "input", owner: "live" }]);
              pressed = w.__stage.state().t;
            }
          }
          const s = w.__stage.state();
          return { t: s.t, beat: s.views[0]!.beat, p: s.views[0]!.p, log: w.__stage.log() };
        }, [...gaps]);
        expect(r.log).toHaveLength(1);
        expect(r.beat, JSON.stringify(r)).toBe(2);
        expect(r.p[2], "mid-press, so equal is not 1 equals 1").toBeGreaterThan(0.05);
        expect(r.p[2]).toBeLessThan(0.95);
        await fresh.stage("input", r.log);
        await fresh.stage("seek", r.t * 1000);
        const s = (await fresh.stage<State>("state")).views[0]!;
        expect(s.beat).toBe(r.beat);
        s.p.forEach((p, i) => expect(p).toBeCloseTo(r.p[i] as number, 9));
      } finally {
        await live.close();
        await fresh.close();
      }
    });
  }

  it("a seek before the open shows the rest state", async () => {
    const h = await openFlag("stage-test&headless");
    try {
      await h.stage("input", OPEN);
      await h.stage("seek", 3000);
      expect(await opacityOf(h)).toBe("1");
      await h.stage("seek", 300);
      expect(await opacityOf(h)).toBe("0");
      // Only the fixture's own CSS animation (the fill-none pulse, running again from 0) is adopted: the floor's fade is not.
      expect((await h.stage<State>("state"))["pageAnimations"]).toBe(1);
    } finally {
      await h.close();
    }
  });

  it("a transition started while the view is held lands on page time", async () => {
    const h = await openFlag("stage-test&headless");
    try {
      // The page scrolls the view out of the band before the open, so the view holds while the floor's fade runs.
      await h.stage("input", [{ t: 0.1, kind: "scroll", y: 3000 }, ...OPEN]);
      await h.stage("seek", 3000);
      const v = await flagView(h);
      expect(v.drawn).toBe(false);
      expect(v.mode).not.toBe("update");
      expect(await opacityOf(h)).toBe("1");
    } finally {
      await h.close();
    }
  });

  it("a script animation under a bound root keeps its own time through a seek", async () => {
    const h = await openFlag("stage-test&headless");
    try {
      // A few live frames first, so a stage that adopted it would have done so before the seek.
      await h.page.waitForFunction("window.__stage.state().t > 0.2", undefined, { timeout: 15_000 });
      const before = await h.page.evaluate<{ state: string; time: number | null }>("window.__fx.spin()");
      await h.stage("input", OPEN);
      await h.stage("seek", 3000);
      const after = await h.page.evaluate<{ state: string; time: number | null }>("window.__fx.spin()");
      expect(before.state).toBe("running");
      expect(after.state).toBe("running");
      expect(after.time).not.toBeNull();
      expect(after.time as number).toBeGreaterThanOrEqual(before.time as number);
      // The floor's fade still runs on the page clock beside it.
      expect(await opacityOf(h)).toBe("1");
    } finally {
      await h.close();
    }
  });

  it("a cue-bound animation keeps its cue value", async () => {
    const h = await openFlag("stage-test&headless");
    try {
      await h.stage("input", OPEN);
      await h.stage("seek", 1500);
      const c = await h.page.evaluate<{ time: number; k: number; len: number }>("window.__fx.cued()");
      // The film runs 4 s linear: at 1.5 s its cue is 0.375, so the bar's animation sits at 375 ms of its 1000.
      expect(c.k).toBeCloseTo(0.375, 9);
      expect(c.time).toBeCloseTo(c.k * c.len, 6);
      // A CSS animation under the same root, inside the page-clocked section: the page clock skips it (the cue paused it), so it follows the cue too.
      const css = await h.page.evaluate<{ time: number; k: number; len: number }>("window.__fx.cssCued()");
      expect(css.time).toBeCloseTo(css.k * css.len, 6);
    } finally {
      await h.close();
    }
  });

  it("a seek after a transition page code started shows the replayed state, with nothing left adopted", async () => {
    const h = await openFlag("stage-test&headless");
    try {
      await h.page.waitForFunction("window.__stage.state().t > 0.2", undefined, { timeout: 15_000 });
      // What a seek to 0.3 s leaves adopted on a page that did nothing else: the fixture's own CSS animations (the fill-none pulse).
      await h.stage("seek", 300);
      const base = (await h.stage<State>("state"))["pageAnimations"];
      expect(base).toBe(1);
      await h.stage("seek", 300);
      // Not in the log: the page toggles a class, the browser starts the transition, the stage adopts it on the next step.
      await h.page.evaluate("window.__fx.toggleLive(true)");
      await h.page.waitForFunction("window.__stage.state().pageAnimations >= 1", undefined, { timeout: 15_000 });
      const mid = await h.page.evaluate<{ opacity: string; animations: number }>("window.__fx.live()");
      expect(mid.animations).toBe(1);
      expect(Number(mid.opacity)).toBeLessThan(1);
      await h.stage("seek", 300);
      // The replay does not make the page's change again, so the seek drops the adopted transition: the rule's own value shows, none is held paused mid-way.
      expect((await h.stage<State>("state"))["pageAnimations"]).toBe(base);
      expect(await h.page.evaluate<{ opacity: string; animations: number }>("window.__fx.live()")).toEqual({ opacity: "1", animations: 0 });
    } finally {
      await h.close();
    }
  });

  it("a finite CSS animation with no fill that finished starts again on a seek back", async () => {
    const h = await openFlag("stage-test&headless");
    try {
      await h.stage("seek", 3000);
      expect(await h.page.evaluate<number>("window.__fx.pulseX()")).toBe(0);
      await h.stage("seek", 300);
      // The animation runs 1 s linear over 160 px: at 0.3 s it sits at 48 px, as a page that played 0.3 s would show it.
      expect(await h.page.evaluate<number>("window.__fx.pulseX()")).toBeCloseTo(48, 3);
    } finally {
      await h.close();
    }
  });

  it("a seek does not replay a finished animation whose root was unbound while its element stays", async () => {
    const h = await openFlag("stage-test&headless&unbind");
    try {
      // The one-second animation plays on the page clock and finishes; then the page unbinds its root.
      await h.page.waitForFunction("window.__stage.state().t > 1.3", undefined, { timeout: 15_000 });
      expect(await h.page.evaluate<string[]>("window.__fx.goneAnims()")).toEqual([]);
      await h.page.evaluate("window.__fx.unbindGone()");
      await h.stage("seek", 3000);
      // The stage no longer owns it: a seek leaves it finished, as the page left it, never running again from 0.
      expect(await h.page.evaluate<string[]>("window.__fx.goneAnims()")).toEqual([]);
    } finally {
      await h.close();
    }
  });

  it("an animation already running when its root is bound keeps its phase", async () => {
    const h = await openFlag("stage-test&headless");
    try {
      await h.page.waitForFunction("window.__stage.state().t > 0.6", undefined, { timeout: 15_000 });
      const before = await h.page.evaluate<number>("window.__fx.lateTime()");
      expect(before).toBeGreaterThan(500);
      const t0 = (await h.stage<State>("state")).t;
      await h.page.evaluate("window.__fx.bindLate()");
      await h.page.waitForFunction(`window.__stage.state().t > ${t0 + 0.1}`, undefined, { timeout: 15_000 });
      // Adopted where it stood: never earlier than it was, not restarted at 0.
      expect(await h.page.evaluate<number>("window.__fx.lateTime()")).toBeGreaterThanOrEqual(before);
      expect(await h.stage<unknown[]>("clocked")).toHaveLength(2);
    } finally {
      await h.close();
    }
  });
});

describe("a view that answers rest", () => {
  it("still draws each frame: the target differs between two frames of a scene that changes colour and answers rest", async () => {
    const h = await openFlag("stage-test&headless&rest", [PUMP]);
    try {
      const read = (k: number) =>
        h.page.evaluate((k) => {
          const w = window as unknown as { __k?: number; __pump(ms: number): void; __stage: { target(id: string): { data: Float32Array } | null; state(): { views: { restSince: number | null }[] } } };
          for (let i = w.__k ?? 0; i <= k; i++) w.__pump((i * 1000) / 60);
          w.__k = k + 1;
          const t = w.__stage.target("v");
          return { px: t ? t.data[0]! : null, rest: w.__stage.state().views[0]!.restSince };
        }, k);
      const a = await read(10);
      const b = await read(14);
      expect(a.rest).not.toBeNull();
      expect(a.px).not.toBeNull();
      expect(b.px).not.toBeNull();
      // 4 frames of 1/60 s apart: 0.6 * 4/60 = 0.04 in the scene's linear light.
      expect(Math.abs((b.px as number) - (a.px as number))).toBeGreaterThan(0.01);
    } finally {
      await h.close();
    }
  });
});

describe("page CSS when the stage stops stepping", () => {
  /** Pumps the fixture to mid-fade, then stops the stage by `stop`; the fade must move on by the document timeline alone. */
  async function fadeAfter(stop: "lose" | "dispose"): Promise<{ mid: number; after: number }> {
    const live = await openFlag("stage-test&headless", [PUMP]);
    try {
      const mid = await live.page.evaluate(() => {
        const w = window as unknown as { __pump(ms: number): void; __stage: { feed(e: unknown[]): void }; __fx: { opacity(): string } };
        for (let k = 0; k <= 30; k++) w.__pump((k * 1000) / 60);
        w.__stage.feed([{ t: 0, kind: "flag", name: "open", v: true }]);
        for (let k = 31; k <= 90; k++) w.__pump((k * 1000) / 60);
        return Number(w.__fx.opacity());
      });
      expect(mid).toBeGreaterThan(0.05);
      expect(mid).toBeLessThan(0.95);
      await live.page.evaluate(
        (how) =>
          new Promise<void>((resolve, reject) => {
            const fx = (window as unknown as { __fx: { stage: { renderer: { domElement: HTMLCanvasElement }; dispose(): void } } }).__fx;
            if (how === "dispose") {
              fx.stage.dispose();
              return resolve();
            }
            const canvas = fx.stage.renderer.domElement;
            const ext = canvas.getContext("webgl2")?.getExtension("WEBGL_lose_context");
            if (!ext) return reject(new Error("WEBGL_lose_context is missing"));
            canvas.addEventListener("webglcontextlost", () => resolve(), { once: true });
            ext.loseContext();
          }),
        stop,
      );
      // No frame steps the page now (the pumped loop is not running either): the fade moves by the document timeline alone.
      await live.page.waitForTimeout(250);
      return { mid, after: Number(await opacityOf(live)) };
    } finally {
      await live.close();
    }
  }

  it("a transition mid-fade keeps advancing after the WebGL context is lost", async () => {
    const r = await fadeAfter("lose");
    expect(r.after).toBeGreaterThan(r.mid + 0.01);
  });

  it("a transition mid-fade keeps advancing after the stage is disposed", async () => {
    const r = await fadeAfter("dispose");
    expect(r.after).toBeGreaterThan(r.mid + 0.01);
  });
});

// ---- React commits inside each step ----

const REACT_PAGE = "/test/pages/fixtures/react-flag.html";

describe("React commits inside each step", () => {
  // React ships CommonJS, so the fixture is bundled into one classic script beside the built fixture (dist/, which `pnpm build` makes anew).
  beforeAll(async () => {
    const { bundleReact } = await import("./fixtures/gate-bundle.ts");
    await bundleReact(ROOT, path.join(ROOT, "dist/test/pages/fixtures/react-flag"));
  }, 120_000);

  it("React content that follows a flag or the clock lands in its replay step", async () => {
    const h = await openPage(`${server.url}${REACT_PAGE}?stage-test&headless`, { viewport: VIEWPORT });
    const errors: string[] = [];
    h.page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });
    try {
      await h.page.waitForFunction("window.__fx !== undefined", undefined, { timeout: 15_000 });
      await h.stage("input", OPEN);
      // The flag at 0.5 s, then 1 s: the 0.5 s fade React renders after the flag has ended.
      await h.stage("seek", 1500);
      // No wait for React's scheduler: the commit wrapper has put what the replay rendered into the DOM by the time the seek returns.
      // `#opened` follows the flag (a replayed event); `#ticked` follows the clock (a bind write in a replay step, at 0.8 s: the fade ends at 1.3 s).
      expect(await h.page.evaluate<string | null>("window.__fx.opacity('opened')")).toBe("1");
      expect(await h.page.evaluate<string | null>("window.__fx.opacity('ticked')")).toBe("1");
      expect(await h.page.evaluate<number>("window.__fx.running()")).toBe(0);
      expect((await h.stage<State>("state"))["pageAnimations"]).toBe(0);
      expect(errors).toEqual([]);
    } finally {
      await h.close();
    }
  });

  it("a seek lands a React-rendered fade where live play had it, mid-fade", async () => {
    let seeked = Number.NaN;
    const h = await openReady(`${server.url}${REACT_PAGE}?stage-test&headless`, { ready: "window.__fx !== undefined", viewport: VIEWPORT });
    try {
      await h.stage("input", OPEN);
      // 0.25 s after the flag, inside the 0.5 s fade: a commit some steps late would show here, and an end-state read would not.
      await h.stage("seek", 750);
      seeked = Number(await h.page.evaluate<string | null>("window.__fx.opacity('opened')"));
    } finally {
      await h.close();
    }
    const live = await openReady(`${server.url}${REACT_PAGE}?stage-test&headless`, { ready: "window.__fx !== undefined", viewport: VIEWPORT, initScripts: [PUMP] });
    try {
      type W = { __pump(ms: number): void; __stage: { state(): { t: number } }; __fx: { stage: { setFlag(n: string, v: boolean): void }; opacity(id: string): string | null } };
      await live.page.evaluate(() => {
        const w = window as unknown as W;
        for (let k = 0; k <= 30; k++) w.__pump((k * 1000) / 60);
        w.__fx.stage.setFlag("open", true);
      });
      // The flag came from outside a frame, so React commits it at its own priority, between two frames, as a live page's would.
      await live.page.waitForFunction("window.__fx.opacity('opened') !== null", undefined, { timeout: 15_000 });
      const r = await live.page.evaluate(() => {
        const w = window as unknown as W;
        for (let k = 31; k <= 45; k++) w.__pump((k * 1000) / 60);
        return { t: w.__stage.state().t, opacity: Number(w.__fx.opacity("opened")) };
      });
      expect(r.t).toBeCloseTo(0.75, 9);
      expect(r.opacity).toBeGreaterThan(0.05);
      expect(r.opacity).toBeLessThan(0.95);
      expect(Math.abs(seeked - r.opacity)).toBeLessThan(1e-6);
    } finally {
      await live.close();
    }
  });
});

describe("?seek: motion-kit's fixed clock", () => {
  it("starts no live loop; __seek draws once and __state reports values, events, units and objects", async () => {
    const h = await open("seek&still");
    try {
      await h.page.waitForTimeout(100);
      const first = await h.page.evaluate<SeekState>("window.__state()");
      expect(await h.page.evaluate("window.__stage")).toBeUndefined();
      await h.page.evaluate("window.__seek(1000)");
      const s = await h.page.evaluate<SeekState>("window.__state()");
      // The film runs 20 s linear: 1 s is 0.05. The live view's reveal (1 s) starts one step in, so it is nearly done.
      expect(s.values["film.slide"]).toBeCloseTo(0.05, 9);
      expect(s.values["live.reveal"]).toBeGreaterThan(0.9);
      expect(first.values["film.slide"]).toBe(0);
      expect(s.units["film.slide"]).toBe("ratio");
      expect(s.events["live.set"]).toBe(0);
      expect(s.events["live.reveal"]).toBeGreaterThan(0);
      expect(s.objects["live"]!.box).toHaveLength(4);
      expect(s.objects["live"]!.box.every(Number.isFinite)).toBe(true);
      expect(s.objects["live"]!.moves).toEqual(["live.base", "live.reveal", "live.press"]);
      // Every move names a value.
      for (const m of s.objects["live"]!.moves) expect(s.values).toHaveProperty(m);
    } finally {
      await h.close();
    }
  });
});

// ---- motion-kit's gate on a stage page ----

/** The folder of the main checkout: this one, or in a git worktree the one it was made from, since motion-kit sits beside that. */
function mainCheckout(): string {
  try {
    return path.dirname(execFileSync("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim());
  } catch {
    return ROOT; // Not a git checkout (an unpacked copy).
  }
}

/** motion-kit's built CLI: the file `MOTION_KIT_CLI` names, or a motion-kit checkout beside this repo's main checkout, built. */
function motionKitCli(): string | undefined {
  const fromEnv = process.env["MOTION_KIT_CLI"];
  const beside = path.join(mainCheckout(), "..", "motion-kit", "dist", "src", "cli", "motion-kit.js");
  for (const cli of [fromEnv, beside]) if (cli && existsSync(cli)) return cli;
  return undefined;
}

const cli = motionKitCli();

describe("motion-kit gate", () => {
  // The gate opens a page from file://. Module scripts do not load from there, so the test builds the page into one classic script
  // (and three into another) with the bundler vitest already carries. The motion-kit CLI is optional: without it the case does not run.
  it("runs on a stage page: passed or partial, with no noHook and no audit failure", async ({ skip }) => {
    if (cli === undefined) return skip("no motion-kit CLI: set MOTION_KIT_CLI or build motion-kit beside this repo");
    const dir = await mkdtemp(path.join(os.tmpdir(), "stage-kit-gate-"));
    try {
      const { bundle } = await import("./fixtures/gate-bundle.ts");
      await bundle(ROOT, dir);
      const html = (await readFile(path.join(ROOT, "test/pages/fixtures/seek.html"), "utf8")).replace(
        /<script type="module" src="[^"]+"><\/script>/,
        `<script src="${pathToFileURL(path.join(dir, "three.js")).href}"></script>\n<script src="./page.js"></script>`,
      );
      const file = path.join(dir, "seek.html");
      await writeFile(file, html);
      const out = await new Promise<string>((resolve) => {
        execFile(process.execPath, [cli as string, "gate", file], { timeout: 140_000, maxBuffer: 16 * 1024 * 1024 }, (_e, stdout, stderr) => resolve(stdout + stderr));
      });
      const first = out.split("\n").find((l) => /^(passed|partial|failed)/.test(l)) ?? "";
      expect(first, out).toMatch(/^(passed|partial)/);
      expect(out).not.toMatch(/\bnoHook\b|\baudit:/);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }, 150_000);
});

describe("the seek checks' moments and a clock beat", () => {
  // seekMoments opens the page, loads the log, seeks to its last input and reads every view's and player's sheet: the settle after the last
  // input is the latest moment those sheets play to on their own. A player whose one beat is an hour-long clock must not make it an hour.
  const momentsOn = (query: string): Promise<number[]> =>
    seekMoments({ seekMs: null, log: LOG, wants: () => true, open: () => open(query) } as unknown as GateCtx);

  it("with --log, a page player whose beat is marked a clock adds no settle: the moments are the page's without it", async () => {
    const plain = await momentsOn("stage-test&headless");
    const withClock = await momentsOn("stage-test&headless&clock");
    // The film's 20 s beat is the longest settle; the last moment is the last input (3 s) plus it plus two steps.
    expect(plain.at(-1)).toBeLessThan(60_000);
    expect(withClock, "the hand's clock beat is not a settle").toEqual(plain);
  });

  it("without --log, a clock beat's midpoint and end are not moments either", async () => {
    // The gate reads a page's state once, at load, and hands it to its checks.
    const atLoad = async (query: string): Promise<GateState> => {
      const h = await open(query);
      try {
        return await readState(h);
      } finally {
        await h.close();
      }
    };
    const ctx = (query: string) => ({ seekMs: null, log: null, atLoad: () => atLoad(query) }) as unknown as GateCtx;
    const plain = await seekMoments(ctx("stage-test&headless"));
    const withClock = await seekMoments(ctx("stage-test&headless&clock"));
    expect(withClock).toEqual(plain);
    expect(Math.max(...withClock)).toBeLessThan(60_000);
  });
});

