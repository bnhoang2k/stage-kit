import { describe, expect, it } from "vitest";
import type { PageHandle } from "../../src/checks/harness.ts";
import { runGate } from "../../src/checks/gate.ts";
import type { InputEvent } from "../../src/stage/input-log.ts";
import { PUMP, play } from "./pump.ts";
import { ROOT, onCanvas, openReady, serveRepo } from "./rig.ts";

// The logged open: a section that opens on a DOM click (fixtures/open.ts) sets a stage flag, and its open's work runs in the flag's listener. A
// seek of a fresh page with the live run's log opens it again, so the view's beats, the page's open state and the pixels match the live run.

const server = serveRepo();

type Ev = { t: number; kind?: string; name?: string; v?: boolean; owner?: string; y?: number; beat?: number; value?: string; ms?: number };

/**
 * The viewer's inputs in a live log: every entry but scrolls and stalls. A frame the live page took longer than MAX_DT for is logged as a `gap`
 * (its cut-off wall time), so a replay feeds it back to the players that run through a stall. That is the page's own
 * measurement, not the viewer's, and how many there are depends on the machine's load; each one must still carry its cut-off.
 */
function viewerInputs(log: readonly Ev[]): Ev[] {
  for (const g of log.filter((e) => e.kind === "gap")) expect(g.ms, "a logged stall carries its cut-off").toBeGreaterThan(0);
  return log.filter((e) => e.kind !== "scroll" && e.kind !== "gap");
}
type Taken = { t: number; beat: number; p: number[]; state: string; label: string; hash: number; app: string };

const open = (extra = "", initScripts: string[] = []): Promise<PageHandle> =>
  openReady(`${server.url}/test/pages/fixtures/open.html?stage-test&headless${extra}`, { ready: "window.__fx !== undefined", viewport: { width: 1280, height: 720 }, initScripts });

/** Scrolls the page to the section, and lets the scroll's event reach the stage before its next frame. */
const reach = (h: PageHandle): Promise<void> =>
  h.page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        window.addEventListener("scroll", () => resolve(), { once: true });
        window.scrollTo(0, 1000);
      }),
  );

/** Waits until the stage's page clock has moved `s` seconds past now. */
async function waitPage(h: PageHandle, s: number): Promise<void> {
  const t0 = await h.page.evaluate(() => (window as unknown as { __stage: { state(): { t: number } } }).__stage.state().t);
  await h.page.waitForFunction((end) => (window as unknown as { __stage: { state(): { t: number } } }).__stage.state().t >= end, t0 + s, { timeout: 15_000, polling: 16 });
}

/** The view's clock, the section's open state, the label, and a hash of the drawing buffer. */
const take = (h: PageHandle): Promise<Taken> =>
  onCanvas(
    h,
    `(() => {
      const s = window.__stage.state();
      const v = s.views.find((x) => x.id === "sec");
      const { state = "", app = "" } = document.getElementById("sec").dataset;
      return { t: s.t, beat: v.beat, p: [...v.p], state, label: document.getElementById("label").textContent ?? "", app, hash: px.hashOf(px.readAll(gl, canvas)) };
    })()`,
  );

const click = (h: PageHandle, id: string): Promise<void> => h.page.evaluate((i) => (document.getElementById(i) as HTMLElement).click(), id);

describe("a click-opened view is a logged stage input", () => {
  it("records scroll, open and two nexts live; a fresh page seeked to a later moment with that log matches the live run", async () => {
    const live = await open();
    let log: Ev[];
    let ref: Taken;
    try {
      // Reach: the section is below the fold.
      await live.page.evaluate(() => window.scrollTo(0, 1000));
      await waitPage(live, 0.2);
      await click(live, "opener");
      // The landing (0.4 s) then the arm into beat 1, which plays 0.5 s.
      await waitPage(live, 1.2);
      await click(live, "next");
      await waitPage(live, 0.8);
      await click(live, "next");
      await waitPage(live, 0.8);
      ref = await take(live);
      log = await live.stage<Ev[]>("log");
    } finally {
      await live.close();
    }
    expect(ref.beat).toBe(3);
    expect(ref.p).toEqual([1, 1, 1, 1]);
    expect(ref.state).toBe("open");
    expect(ref.label).toBe("beat 3");
    // The log holds the viewer's inputs only: the scroll, the open, the two nexts. The arm into beat 1 (a binding's advance) and the landing
    // player's start (the open listener's work) are the page's response to the stage, which a replay makes again: they are not logged.
    const kinds = viewerInputs(log).map((e) => (e.kind === "flag" ? `flag ${e.name}=${e.v}` : `${e.kind} ${e.owner}`));
    expect(kinds).toEqual(["flag open:sec=true", "step sec", "step sec"]);
    expect(log.some((e) => e.kind === "scroll" && e.y === 1000)).toBe(true);

    // Two fresh pages, the second run 0.3 s live first, seek to a moment after the live run with the log: each matches the live run.
    const ms = Math.round(ref.t * 1000) + 500;
    for (const wait of [0, 0.3]) {
      const h = await open();
      try {
        await waitPage(h, wait);
        await h.stage("input", log);
        await h.stage("seek", ms);
        const got = await take(h);
        expect({ beat: got.beat, p: got.p, state: got.state, label: got.label, hash: got.hash }).toEqual({ beat: ref.beat, p: ref.p, state: ref.state, label: ref.label, hash: ref.hash });
        // A second seek in the same page, to the moment between the open and the first next, then back to the end: the flag's reset closes
        // what the first seek opened, so the page lands where a fresh one does.
        const open1 = log.find((e) => e.kind === "flag") as Ev;
        await h.stage("seek", Math.round(open1.t * 1000) + 100);
        const mid = await take(h);
        expect(mid.state).toBe("open");
        expect(mid.beat).toBe(0);
        await h.stage("seek", ms);
        expect((await take(h)).hash).toBe(ref.hash);
      } finally {
        await h.close();
      }
    }
  });
});

describe("a direct pick and a named value are logged stage inputs", () => {
  it("a go cuts with no catch-up, a value reaches its listener, and a seek with the log makes both again", async () => {
    // The page's frames come from the test (pump.ts), so the pick and the go fall in the same moment of the beat however busy the machine is.
    const live = await open("", [PUMP]);
    let log: Ev[];
    let ref: Taken;
    let cut: Taken;
    try {
      await reach(live);
      await play(live, 0.2);
      await click(live, "opener");
      await play(live, 0.6); // landed, armed into beat 1, mid-way through it
      const mid = await take(live);
      expect(mid.beat).toBe(1);
      expect(mid.p[1]).toBeGreaterThan(0);
      expect(mid.p[1]).toBeLessThan(1);
      await live.page.evaluate(() => (window as unknown as { __fx: { pick(a: string): void } }).__fx.pick("b"));
      await live.page.evaluate(() => (window as unknown as { __fx: { jump(b: number): void } }).__fx.jump(3));
      cut = await take(live);
      await play(live, 0.8);
      ref = await take(live);
      log = await live.stage<Ev[]>("log");
    } finally {
      await live.close();
    }
    // the cut: beat 3 at once, beat 2 never played (a catch-up would leave it > 0)
    expect(cut.beat).toBe(3);
    expect(cut.p[2]).toBe(0);
    expect(ref.app).toBe("b");
    const kinds = viewerInputs(log).map((e) => (e.kind === "flag" ? `flag ${e.name}=${e.v}` : e.kind === "value" ? `value ${e.name}=${e.value}` : e.kind === "go" ? `go ${e.owner} ${e.beat}` : `${e.kind} ${e.owner}`));
    expect(kinds).toEqual(["flag open:sec=true", "value sec:app=b", "go sec 3"]);

    const ms = Math.round(ref.t * 1000);
    const h = await open();
    try {
      await h.stage("input", log);
      await h.stage("seek", ms);
      const got = await take(h);
      expect({ beat: got.beat, p: got.p, app: got.app, hash: got.hash }).toEqual({ beat: ref.beat, p: ref.p, app: ref.app, hash: ref.hash });
      // a seek to before the value was set puts it back to its first value ("" here), and the same page seeks forward again
      const set = log.find((e) => e.kind === "value") as Ev;
      await h.stage("seek", Math.max(0, Math.round(set.t * 1000) - 50));
      expect((await take(h)).app).toBe("");
      await h.stage("seek", ms);
      expect((await take(h)).app).toBe("b");
    } finally {
      await h.close();
    }
  });
});

// The gate on the same section, mounted only when it is reached (?lazy). The four replay checks open a fresh page at scroll 0, where the view does
// not exist yet: without a log each one has nothing of "sec" to test, and the "views:" guard fails the run. With a recorded log they reach it,
// open it and test it.
const PAGE = "test/pages/fixtures/open.html?lazy";
const REPLAY = ["seek-twice", "page-seek", "scrub-symmetry", "reduced-collapse"];

describe("the gate's --log and its views guard", () => {
  it("--views: a named view that no asked check tested is a views: failure, even though it appears on the walk", async () => {
    const r = await runGate({ root: ROOT, page: PAGE, checks: ["seek-twice"], views: ["sec"] });
    expect(r.ok).toBe(false);
    expect(r.failures).toEqual([
      'views: --views names "sec", but no asked check tested it (seek-twice each reported n/a or never listed it); pass --log with a recorded input log that reaches and opens it',
    ]);
  }, 120_000);

  it("--views: a view that is mounted and listed but never opened is not tested, so a log that never opens it is a views: failure", async () => {
    // The same fixture without ?lazy: "sec" exists at load, held at beat 0. A log of one scroll to the top never opens it, so seek-twice sees it
    // at rest in both pages: it is listed, not exercised. Without `exercised` this run passed.
    const r = await runGate({ root: ROOT, page: "test/pages/fixtures/open.html", checks: ["seek-twice"], views: ["sec"], log: [{ t: 0.1, kind: "scroll", y: 0 }] as InputEvent[] });
    expect(r.ok).toBe(false);
    expect(r.failures.filter((l) => l.startsWith("views:"))).toHaveLength(1);
  }, 120_000);

  it("--log: with a live run's log, the four replay checks test the lazily mounted, click-opened view and pass", async () => {
    const live = await open("&lazy", [PUMP]);
    let log: InputEvent[];
    try {
      await reach(live);
      await play(live, 0.3);
      await click(live, "opener");
      await play(live, 1.2);
      await click(live, "next");
      await play(live, 0.8);
      await click(live, "next");
      await play(live, 0.8);
      log = await live.stage<InputEvent[]>("log");
    } finally {
      await live.close();
    }
    const r = await runGate({ root: ROOT, page: PAGE, checks: REPLAY, views: ["sec"], log });
    expect(r.failures).toEqual([]);
    expect(r.na).toEqual([]);
    expect(r.ok).toBe(true);
  }, 120_000);
});
