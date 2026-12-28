// The gate's `lens-focus`: a lens's subject is sharp at the view's moments. The other checks that read one view are in gate-views.test.ts.
import { afterAll, describe, expect, it } from "vitest";
import { closeBrowser } from "../../src/checks/harness.ts";
import type { InputEvent } from "../../src/stage/input-log.ts";
import { formatReport, runGate } from "../../src/checks/gate.ts";
import { FAULTS, FIX, LIMIT_MS, ROOT, faultPages, latePages, nothing, run } from "./gate-run.ts";

afterAll(closeBrowser);

describe("the gate: a lens and its subject", () => {
  faultPages("gate-focus");

  it("lens-focus: a shot that sets soft passes, and the gate prints it", async () => {
    const r = await run(`${FAULTS}/lens-focus.html?soft`, ["lens-focus"]);
    expect(r.failures).toEqual([]);
    expect(formatReport(r)).toContain('warning: lens-focus: view "b" blurs its subject on purpose (soft: true) at the end of beat "only"');
  }, LIMIT_MS);

  it("lens-focus: the lens fixture, focused on its subject, passes", async () => {
    const r = await run(`${FIX}/lens.html`, ["lens-focus"]);
    expect(r.failures).toEqual([]);
    expect(r.na).toEqual([]);
    expect(r.untested).toEqual([]);
  }, LIMIT_MS);

  it("lens-focus: a page with no lens says n/a", async () => {
    const r = await run(`${FIX}/two-views.html`, ["lens-focus"]);
    expect(r.failures).toEqual(nothing("lens-focus"));
    expect(r.na).toEqual(["n/a: lens-focus: no view reports a lens (createLens, which reports only where it draws its effects)"]);
    expect(r.untested).toEqual([]);
  }, LIMIT_MS);

  it("lens-focus: a subject out of the frame at every moment is not judged, and its view is listed as untested", async () => {
    const r = await run(`${FAULTS}/lens-focus.html?out`, ["lens-focus"]);
    expect(r.failures).toEqual(nothing("lens-focus"));
    expect(r.na).toEqual([]);
    expect(r.untested).toEqual(['untested: lens-focus: view "b"']);
  }, LIMIT_MS);

  // The hand-off owns view b, so the reports come from its sides. The beat ends at 1 s, early in the 30 s run, where both sides are sharp.
  for (const p of [0.25, 0.5, 0.75]) {
    it(`lens-focus: a subject blurred only at p = ${p} of a hand-off fails, at that moment alone`, async () => {
      const r = await run(`${FAULTS}/lens-focus.html?handoff=${p}`, ["lens-focus"]);
      expect(r.failures).toEqual([expect.stringContaining(`lens-focus: view "b" is out of focus at p = ${p} of hand-off "crossfade": its subject's blur is 0.02000 of the frame's height`)]);
      expect(r.untested).toEqual([]);
    }, LIMIT_MS);
  }

  it("lens-focus: a hand-off in view b that draws view a's live scene is judged as b's picture", async () => {
    const r = await run(`${FAULTS}/lens-focus.html?handoff&side`, ["lens-focus"]);
    expect(r.failures).toEqual([expect.stringContaining('lens-focus: view "b" is out of focus at p = 0.5 of hand-off "crossfade": its subject\'s blur is 0.02000 of the frame\'s height')]);
    expect([r.untested, r.na]).toEqual([[], []]);
  }, LIMIT_MS);

  it("lens-focus: a view the scheduler holds is not judged, and is listed as untested", async () => {
    // Two heavy lens views in one window: the second is held and never draws, and it is the one out of focus.
    const r = await run(`${FAULTS}/lens-focus.html?pair`, ["lens-focus"]);
    expect(r.failures).toEqual([]);
    expect(r.na).toEqual([]);
    expect(r.untested).toEqual(['untested: lens-focus: view "b" was not drawn (mode hold) at the end of beat "only"', 'untested: lens-focus: view "b"']);
  }, LIMIT_MS);

  it("lens-focus: what a view reported before it was held is not judged at a later moment", async () => {
    const r = await runGate({ root: ROOT, page: `${FAULTS}/lens-focus.html?ok&closes`, checks: ["lens-focus"], log: [{ t: 0.5, kind: "value", name: "shut", value: "on" }] as InputEvent[] });
    expect(r.failures).toEqual(nothing("lens-focus"));
    expect(r.untested).toEqual(['untested: lens-focus: view "b" was not drawn (mode hold) at the end of beat "only"', 'untested: lens-focus: view "b"']);
  }, LIMIT_MS);

  // At 0.033 (the beat's end) the seek drops the run, so the first still finds none. At 0.5 the still itself drops it.
  for (const [at, p] of [["0.033", 0.25], ["0.5", 0.5]] as const) {
    it(`lens-focus: a hand-off that throws at p = ${at} fails the check instead of leaving old reports to be judged`, async () => {
      const r = await run(`${FAULTS}/lens-focus.html?handoff&throws=${at}`, ["lens-focus"]);
      expect(r.failures).toEqual([`lens-focus: could not run: hand-off "crossfade" of view "b" was dropped before or at p = ${p} (it threw: see the page's console)`, 'page: the page logged stage-kit: hand-off "crossfade" failed in view "b": planted: the hand-off throws']);
    }, LIMIT_MS);
  }

  it("lens-focus: a view the page mounts only once scrolled to is judged, not passed over", async () => {
    const r = await run(`${FAULTS}/lens-focus.html?scroll`, ["lens-focus"]);
    expect(r.failures).toEqual([expect.stringMatching(/^lens-focus: view "b" is out of focus at the end of beat "only"/)]);
  });

  it("lens-focus: a blur that is no number fails", async () => {
    const r = await run(`${FAULTS}/lens-focus.html?nan`, ["lens-focus"]);
    expect(r.failures).toEqual([expect.stringMatching(/^lens-focus: view "b" has no focus at the end of beat "only": its subject's blur is NaN/)]);
  }, LIMIT_MS);

  it("lens-focus: --log reads a hand-off that an input makes after the last beat ends", async () => {
    const r = await runGate({ root: ROOT, page: `${FAULTS}/lens-focus.html?handoff&later`, checks: ["lens-focus"], log: [{ t: 3, kind: "value", name: "cut", value: "on" }] as InputEvent[] });
    expect(r.failures).toEqual([expect.stringMatching(/^lens-focus: view "b" is out of focus at p = 0\.5 of hand-off "crossfade"/)]);
  }, LIMIT_MS);

  /** The quarter points of the fixture's first hand-off, as one untested line lists them. */
  const QUARTERS_OF_FIRST = [0.25, 0.5, 0.75].map((p) => `at p = ${p} of hand-off "crossfade"`).join(", ");
  const CUT = [{ t: 3, kind: "value", name: "cut", value: "on" }] as InputEvent[];

  it("lens-focus: a hand-off that an input replaces does not fail the check, and the one in its place is judged", async () => {
    const r = await runGate({ root: ROOT, page: `${FAULTS}/lens-focus.html?handoff&swap`, checks: ["lens-focus"], log: CUT });
    expect(r.failures).toEqual([expect.stringMatching(/^lens-focus: view "b" is out of focus at p = 0\.5 of hand-off "second"/)]);
    expect(r.untested).toEqual([`untested: lens-focus: view "b" was not read (its hand-off was replaced) ${QUARTERS_OF_FIRST}`]);
  }, LIMIT_MS);

  it("lens-focus: a hand-off that goes with its view, taken down by an input, does not fail the check", async () => {
    const r = await runGate({ root: ROOT, page: `${FAULTS}/lens-focus.html?handoff&removed`, checks: ["lens-focus"], log: CUT });
    expect(r.failures).toEqual([]);
    expect(r.untested).toEqual([`untested: lens-focus: view "b" was not drawn (mode gone) ${QUARTERS_OF_FIRST}`]);
  }, LIMIT_MS);

  it("lens-focus: views with no beat that plays by itself are n/a with no lens, and untested with one", async () => {
    const none = await run(`${FAULTS}/clean.html?input`, ["lens-focus"]);
    expect(none.failures).toEqual(nothing("lens-focus"));
    expect(none.na).toEqual(["n/a: lens-focus: no view reports a lens (createLens, which reports only where it draws its effects)"]);
    expect(none.untested).toEqual([]);
    const lens = await run(`${FAULTS}/lens-focus.html?input`, ["lens-focus"]);
    expect(lens.failures).toEqual(nothing("lens-focus"));
    expect(lens.na).toEqual([]);
    expect(lens.untested).toEqual(['untested: lens-focus: view "b"']);
  }, LIMIT_MS);

  latePages(["lens-focus"]);
});
