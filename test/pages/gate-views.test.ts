// The gate's checks that read one view or one hand-off at its moments: `endpoint-identity`, `reverse-mirror` and `hdr-headroom`. `lens-focus` has gate-focus.test.ts.
import { afterAll, describe, expect, it } from "vitest";
import { closeBrowser } from "../../src/checks/harness.ts";
import type { InputEvent } from "../../src/stage/input-log.ts";
import { EXPECT, FAULTS, LIMIT_MS, UNSEEN, faultPages, latePages, named, nothing, run } from "./gate-run.ts";

afterAll(closeBrowser);

describe("the gate: one view, one hand-off", () => {
  faultPages("gate-views");

  it("a page still loading when the stage exists is waited for: its hand-off is tested, not called n/a", async () => {
    const r = await run(`${FAULTS}/handoff-at-load.html?slow`, ["endpoint-identity", "reverse-mirror", "stock-drift"]);
    expect(r.failures).toEqual([]);
    expect(r.na).toEqual([]);
    expect(r.untested).toEqual([]);
  }, LIMIT_MS);

  it("hdr-headroom: a view with an 8-bit target is left out, and the light of another view is still judged", async () => {
    for (const [eight, lit] of [["a", "b"], ["b", "a"]] as const) {
      const r = await run(`${FAULTS}/hdr-headroom.html?eight=${eight}`, ["hdr-headroom"]);
      expect(r.failures[0]).toMatch(new RegExp(`^hdr-headroom: view "${lit}" holds 1\\.000 at its light \\(0\\.5, 0\\.5\\)`));
      expect(r.na).toEqual([]);
      const ok = await run(`${FAULTS}/hdr-headroom.html?ok&eight=${eight}`, ["hdr-headroom"]);
      expect([ok.failures, ok.na, ok.untested]).toEqual([[], [], []]);
    }
    const none = await run(`${FAULTS}/hdr-headroom.html?nofloat`, ["hdr-headroom"]);
    expect([none.failures, none.na]).toEqual([nothing("hdr-headroom"), ["n/a: hdr-headroom: this device draws 8-bit targets, which cannot hold a value above 1.0"]]);
  }, LIMIT_MS);

  latePages(["hdr-headroom"]);

  // Each view is as tall as the window, so a window made taller makes them taller: the second is then never in it. Two heavy views: the scheduler draws
  // one of the two in a window. The third page mounts view b only once it is scrolled to.
  for (const q of ["tall", "heavy&below"]) {
    it(`hdr-headroom: both lights of two lit views are read, and the clamped one fails (?${q})`, async () => {
      const ok = await run(`${FAULTS}/hdr-headroom.html?ok&pair&${q}`, ["hdr-headroom"]);
      expect([ok.failures, ok.untested, ok.na]).toEqual([[], [], []]);
      const bad = await run(`${FAULTS}/hdr-headroom.html?pair&${q}`, ["hdr-headroom"]);
      expect(named(bad.failures)).toEqual(["hdr-headroom"]);
      expect(bad.failures[0]).toMatch(EXPECT["hdr-headroom"]);
    }, LIMIT_MS);
  }

  it("hdr-headroom: a clamped light in a view the page mounts only once scrolled to fails", async () => {
    const r = await run(`${FAULTS}/hdr-headroom.html?scroll`, ["hdr-headroom"]);
    expect(r.failures[0]).toMatch(EXPECT["hdr-headroom"]);
    expect(r.na).toEqual([]);
  }, LIMIT_MS);

  it("a view something holds the whole time is untested in every check that tests views, and the run says that no view was drawn", async () => {
    const r = await run(`${FAULTS}/hdr-headroom.html?held&below`);
    expect(r.failures).toEqual(UNSEEN);
    for (const check of ["seek-twice", "scrub-symmetry", "hdr-headroom", "lens-focus", "first-frame-spike", "stock-drift", "reduced-collapse"]) {
      expect(r.untested).toContain(`untested: ${check}: view "b"`);
    }
    for (const check of ["scrub-symmetry", "first-frame-spike", "reduced-collapse"]) expect(r.untested).toContain(`untested: ${check}: view "b" was not drawn (mode hold)`);
  }, LIMIT_MS);

  // The hand-off of the fault pages, made by a press: with the log that presses, both checks test it. It is on no page before.
  for (const check of ["endpoint-identity", "reverse-mirror"] as const) {
    it(`--log: ${check} tests a hand-off a logged input makes, and finds its fault there`, async () => {
      const without = await run(`${FAULTS}/${check}.html?pressed`, [check]);
      expect([without.failures, without.na]).toEqual([nothing(check), [`n/a: ${check}: no hand-off exists at load or on the walk`]]);
      const r = await run(`${FAULTS}/${check}.html?pressed`, [check], { log: [{ t: 0.3, kind: "value", name: "cut", value: "on" }] as InputEvent[] });
      expect(r.failures).toEqual([expect.stringMatching(EXPECT[check])]);
    }, LIMIT_MS);
  }

  it("endpoint-identity, reverse-mirror: a hand-off whose view is held is untested, with the reason", async () => {
    const r = await run(`${FAULTS}/endpoint-identity.html?held`, ["endpoint-identity", "reverse-mirror"]);
    expect([r.failures, r.na]).toEqual([UNSEEN, []]);
    for (const check of ["endpoint-identity", "reverse-mirror"]) expect(r.untested).toContain(`untested: ${check}: hand-off "crossfade": view "a" was not drawn (mode hold)`);
  }, LIMIT_MS);
});
