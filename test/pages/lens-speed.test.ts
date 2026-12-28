// The gate's `lens-speed`, run through the gate. The times it judges are put in the page's graphics timer by the test, so a verdict here does not hang
// on how fast this Mac's card is, or on what else draws on it.
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { runGate, type GateReport } from "../../src/checks/gate.ts";
import { closeBrowser } from "../../src/checks/harness.ts";
import type { InputEvent } from "../../src/stage/input-log.ts";
import { SPEED_WAIT_MS } from "../../src/checks/lens-speed.ts";
import { nothing } from "./gate-run.ts";
import { ROOT, onCard } from "./rig.ts";

/** What a test changes about every page the gate opens: the graphics card taken away, or a script put in the page before its own code. */
const change = vi.hoisted(() => ({ software: false, init: [] as string[] }));
vi.mock("../../src/checks/harness.ts", async (original) => {
  const real = await original<typeof import("../../src/checks/harness.ts")>();
  const open: typeof real.openPage = (url, opts = {}) =>
    real.openPage(url, { ...opts, ...(change.software && { hardwareGl: false }), initScripts: [...(opts.initScripts ?? []), ...change.init] });
  return { ...real, openPage: open };
});

const FIX = "test/pages/fixtures";
const run = (page: string): Promise<GateReport> => runGate({ root: ROOT, page, checks: ["lens-speed"] });

/** Replaces a method of the WebGL context: `body` answers in its place, with `real` the method and `args` what it was given. */
const patch = (method: string, body: string): string =>
  `{ const real = WebGL2RenderingContext.prototype.${method}; let k = 0; WebGL2RenderingContext.prototype.${method} = function (...args) { ${body} }; }`;
/** The timer's answers are `ms` in turn (QUERY_RESULT, 0x8866, is in ns). */
const times = (...ms: number[]): string =>
  patch("getQueryParameter", `return args[1] === 0x8866 ? ${JSON.stringify(ms)}[k++ % ${ms.length}] * 1e6 : real.apply(this, args);`);

afterAll(closeBrowser);
beforeEach(() => {
  change.software = false;
  change.init = [];
});

describe("lens-speed", () => {
  it("says n/a in software drawing", async () => {
    change.software = true;
    const r = await run(`${FIX}/lens.html`);
    expect(r.na).toEqual([expect.stringMatching(/^n\/a: lens-speed: WebGL draws in software here \(.*SwiftShader/)]);
    expect([r.failures, r.warnings, r.untested]).toEqual([nothing("lens-speed"), [], []]);
  });

  onCard("says n/a in a browser with no graphics timer", async () => {
    change.init = [patch("getExtension", 'return args[0] === "EXT_disjoint_timer_query_webgl2" ? null : real.apply(this, args);')];
    const r = await run(`${FIX}/lens.html`);
    expect(r.na).toEqual([expect.stringMatching(/^n\/a: lens-speed: this browser has no timer for the graphics card \(EXT_disjoint_timer_query_webgl2\) on \S/)]);
    expect([r.failures, r.warnings, r.untested]).toEqual([nothing("lens-speed"), [], []]);
  });

  onCard("says n/a on a page with no lens", async () => {
    const r = await run(`${FIX}/two-views.html`);
    expect(r.na).toEqual(["n/a: lens-speed: no view reports a lens (createLens, which reports only where it draws its effects)"]);
    expect([r.failures, r.warnings, r.untested]).toEqual([nothing("lens-speed"), [], []]);
  });

  onCard("fails a lens over the agreed time, naming the moment", async () => {
    change.init = [times(7.26)];
    const r = await run(`${FIX}/lens.html`);
    expect(r.failures).toEqual(['lens-speed: view "lens" at the end of beat "only": the lens takes 7.26 ms, over the 4 ms allowed (the slowest; 1 of 1 moments are over)']);
  });

  onCard("passes a lens under it by the median of its draws, and says how long it took and on which card", async () => {
    // 9 slow draws of 20: their mean is over the limit and their median is not.
    change.init = [times(...Array<number>(11).fill(1), ...Array<number>(9).fill(10))];
    const r = await run(`${FIX}/lens.html`);
    expect([r.failures, r.untested, r.na]).toEqual([[], [], []]);
    expect(r.warnings).toEqual([expect.stringMatching(/^warning: lens-speed: 1 moment timed, the slowest 1\.00 ms \(view "lens" at the end of beat "only"; limit 4 ms\): the median of 20 draws of the lens alone, level full, on \S/)]);
  });

  onCard("adds up the lens passes of one draw: two lenses of 3 ms are a lens of 6 ms", async () => {
    change.init = [times(3)];
    const r = await run(`${FIX}/faults/lens-focus.html?ok&handoff`);
    expect(r.failures).toEqual([expect.stringMatching(/^lens-speed: view "b" .*: the lens takes 6\.00 ms, over the 4 ms allowed \(the slowest; 4 of 4 moments are over\)$/)]);
  });

  onCard("times view a's live scene as part of view b's picture while b's hand-off draws it", async () => {
    change.init = [times(3)];
    const r = await run(`${FIX}/faults/lens-focus.html?handoff&side`);
    expect([r.failures, r.untested, r.na]).toEqual([[], [], []]);
    // View a at its beat's end, and view b there and at the three quarter points of the hand-off.
    expect(r.warnings).toEqual([expect.stringMatching(/^warning: lens-speed: 5 moments timed, the slowest 3\.00 ms/)]);
  });

  onCard("with --log, times a hand-off that an input makes", async () => {
    change.init = [times(3)];
    // At load view b has one lens (3 ms). The logged input makes the hand-off, whose two sides draw one each (6 ms).
    const r = await runGate({ root: ROOT, page: `${FIX}/faults/lens-focus.html?ok&handoff&later`, checks: ["lens-speed"], log: [{ t: 3, kind: "value", name: "cut", value: "on" }] as InputEvent[] });
    expect(r.failures).toEqual([expect.stringMatching(/^lens-speed: view "b" at p = [\d.]+ of hand-off "crossfade": the lens takes 6\.00 ms/)]);
  });

  onCard("with --log, times a view that a logged input mounts", async () => {
    change.init = [times(3)];
    const r = await runGate({ root: ROOT, page: `${FIX}/faults/lens-focus.html?ok&late`, checks: ["lens-speed"], log: [{ t: 1, kind: "value", name: "open", value: "on" }] as InputEvent[] });
    expect([r.failures, r.untested, r.na]).toEqual([[], [], []]);
    expect(r.warnings).toEqual([expect.stringMatching(/^warning: lens-speed: 1 moment timed, the slowest 3\.00 ms \(view "b"/)]);
  });

  onCard("times each of two lens views by its own lens's times", async () => {
    change.init = [times(3)];
    const r = await run(`${FIX}/faults/lens-focus.html?ok&both`);
    // 6 ms would be the two views' lenses added up.
    expect([r.failures, r.untested]).toEqual([[], []]);
    expect(r.warnings).toEqual([expect.stringMatching(/^warning: lens-speed: 2 moments timed, the slowest 3\.00 ms/)]);
  });

  onCard("times a lens drawn inside another's join as part of the outer one", async () => {
    change.init = [times(3)];
    const r = await run(`${FIX}/faults/lens-focus.html?ok&nested`);
    expect([r.failures, r.untested]).toEqual([[], []]);
    expect(r.warnings).toEqual([expect.stringMatching(/^warning: lens-speed: 1 moment timed, the slowest 3\.00 ms/)]);
  });

  onCard("does not pass a view the walk never visits", async () => {
    change.init = [times(3)];
    // View b is made only on a 1x screen: the check's first page lists it, and the page the walk opens for it, at its own ratio, does not.
    const r = await run(`${FIX}/faults/lens-focus.html?ok&coarse`);
    expect(r.ok).toBe(false);
    expect(r.failures).toEqual(['lens-speed: view "b" was not timed: the walk never visited it. The page the walk opened did not list it, though the first one did']);
  });

  onCard("says n/a on a page whose view mounted on scroll has no lens", async () => {
    const r = await run(`${FIX}/faults/clean.html?scroll`);
    expect([r.ok, r.failures, r.untested]).toEqual([false, nothing("lens-speed"), []]);
    expect(r.na).toEqual(["n/a: lens-speed: no view reports a lens (createLens, which reports only where it draws its effects)"]);
  });

  onCard("times a lens view the page mounts only once scrolled to", async () => {
    change.init = [times(3)];
    const r = await run(`${FIX}/faults/lens-focus.html?ok&scroll`);
    expect([r.failures, r.untested, r.na]).toEqual([[], [], []]);
    expect(r.warnings).toEqual([expect.stringMatching(/^warning: lens-speed: 1 moment timed, the slowest 3\.00 ms \(view "b"/)]);
  });

  onCard("times a lens view whose section loads only once scrolled to", async () => {
    change.init = [times(3)];
    const r = await run(`${FIX}/faults/lens-focus.html?ok&scroll&lazy`);
    expect([r.failures, r.untested, r.na]).toEqual([[], [], []]);
    expect(r.warnings).toEqual([expect.stringMatching(/^warning: lens-speed: 1 moment timed, the slowest 3\.00 ms \(view "b"/)]);
  });

  onCard("times that view at 1080 px when no frame comes for a second after its section mounts", async () => {
    change.init = [times(3)];
    const r = await run(`${FIX}/faults/lens-focus.html?ok&scroll&lazy&slowframe`);
    expect([r.failures, r.untested, r.na]).toEqual([[], [], []]);
    expect(r.warnings).toEqual([expect.stringMatching(/^warning: lens-speed: 1 moment timed, the slowest 3\.00 ms \(view "b"/)]);
  });

  onCard("times a view mounted on scroll whose lens comes only with its second beat", async () => {
    change.init = [times(3)];
    const r = await run(`${FIX}/faults/lens-focus.html?ok&scroll&second`);
    expect([r.failures, r.untested, r.na]).toEqual([[], [], []]);
    expect(r.warnings).toEqual([expect.stringMatching(/^warning: lens-speed: 1 moment timed, the slowest 3\.00 ms \(view "b" at the end of beat "second"/)]);
  });

  onCard("does not pass one view's lens with no moment to time, though another view's was timed", async () => {
    change.init = [times(3)];
    const r = await run(`${FIX}/faults/lens-focus.html?ok&both&input=b`);
    expect(r.ok).toBe(false);
    expect(r.failures).toEqual(['lens-speed: view "b" has a lens and was not timed: no beat end and no hand-off of it drew one, so there was no moment to time']);
    expect(r.warnings).toEqual([expect.stringMatching(/^warning: lens-speed: 1 moment timed, the slowest 3\.00 ms \(view "a"/)]);
  });

  onCard("does not pass a view the card cannot draw 1080 px high, because its box is too small for the window", async () => {
    // A box 20 CSS px high needs a ratio of 54, and the window's canvas is then past the largest side of any card.
    change.init = [times(3), `addEventListener("DOMContentLoaded", () => { document.getElementById("b").style.height = "20px"; });`];
    const r = await run(`${FIX}/faults/lens-focus.html?ok`);
    expect(r.ok).toBe(false);
    expect(r.failures).toEqual([expect.stringMatching(/^lens-speed: view "b" was not timed at the end of beat "only": its picture is \d+ px high, not 1080$/)]);
  });

  onCard("does not pass a moment whose times never come: it is not timed", async () => {
    // QUERY_RESULT_AVAILABLE, 0x8867: never, as on a page that is hidden. The check's own limit is cut to 1 s for the test.
    change.init = [
      patch("getQueryParameter", "return args[1] === 0x8867 ? false : real.apply(this, args);"),
      `{ const real = window.setTimeout.bind(window); window.setTimeout = (f, ms, ...rest) => real(f, ms === ${SPEED_WAIT_MS} ? 1000 : ms, ...rest); }`,
    ];
    const r = await run(`${FIX}/lens.html`);
    expect([r.ok, r.warnings, r.na]).toEqual([false, [], []]);
    expect(r.failures).toEqual([`lens-speed: view "lens" was not timed at the end of beat "only": no answer in ${SPEED_WAIT_MS / 1000} s`]);
  });

  onCard("does not pass a moment whose times the driver marks as wrong", async () => {
    // GPU_DISJOINT_EXT, 0x8FBB.
    change.init = [patch("getParameter", "return args[0] === 0x8fbb ? true : real.apply(this, args);")];
    const r = await run(`${FIX}/lens.html`);
    expect([r.ok, r.warnings, r.na]).toEqual([false, [], []]);
    expect(r.failures).toEqual(['lens-speed: view "lens" was not timed at the end of beat "only": only 0 of 20 draws gave a time']);
  });

  onCard("does not pass a view with a lens and no moment to time", async () => {
    const r = await run(`${FIX}/faults/lens-focus.html?ok&input`);
    expect([r.ok, r.warnings, r.na]).toEqual([false, [], []]);
    expect(r.failures).toEqual(['lens-speed: view "b" has a lens and was not timed: no beat end and no hand-off of it drew one, so there was no moment to time']);
  });
});
