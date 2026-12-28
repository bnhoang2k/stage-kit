// The gate's check that opens the page as a visitor who asks for reduced motion: `reduced-collapse`.
import { afterAll, describe, expect, it } from "vitest";
import { closeBrowser } from "../../src/checks/harness.ts";
import { runGate } from "../../src/checks/gate.ts";
import { EXPECT, FAULTS, LIMIT_MS, ROOT, faultPages, latePages, named, nothing, run } from "./gate-run.ts";

afterAll(closeBrowser);

describe("the gate: reduced motion", () => {
  faultPages("gate-reduced");

  it("reduced-collapse: a scene that moves only during an earlier beat's hold fails, naming that beat; the same two-beat page with nothing planted passes", async () => {
    const r = await run(`${FAULTS}/reduced-collapse.html?hold`);
    expect(r.failures.filter((l) => l.includes("could not run"))).toEqual([]);
    expect(named(r.failures)).toEqual(["reduced-collapse"]);
    expect(r.failures[0]).toMatch(/^reduced-collapse: under reduced motion view "b" changed colour by [\d.]+\/255 at \(\d+, \d+\) over 0\.5 s after beat "first" landed/);
    const ok = await run(`${FAULTS}/reduced-collapse.html?ok&two`, ["reduced-collapse"]);
    expect(ok.failures).toEqual([]);
  }, LIMIT_MS);

  it("reduced-collapse: a scene that picks its motion when it is first shown is first shown under reduced motion", async () => {
    // View b stands in the first window, or (?below) under it, so the check scrolls to it.
    for (const where of ["", "&below"]) {
      const only = (q: string) => runGate({ root: ROOT, page: `${FAULTS}/reduced-collapse.html?${q}${where}`, checks: ["reduced-collapse"], views: ["b"] });
      expect([where, (await only("shown")).failures]).toEqual([where, [expect.stringMatching(EXPECT["reduced-collapse"])]]);
      const ok = await only("shown&ok");
      expect([where, ok.failures, ok.warnings]).toEqual([where, [], []]);
    }
  }, LIMIT_MS);

  it("reduced-collapse: a view shown long before the rest of the page has loaded is sampled from its first beat", async () => {
    // View a's first beat and its hold are over 1.0 s after it shows. For 5 s the page has work of its own, or the browser still loads the page.
    for (const slow of ["load", "picture"]) {
      const r = await runGate({ root: ROOT, page: `${FAULTS}/reduced-collapse.html?ok&two&${slow}=5000`, checks: ["reduced-collapse"], views: ["a"] });
      expect([slow, r.failures, r.untested]).toEqual([slow, [], []]);
    }
  }, LIMIT_MS);

  it("reduced-collapse: a view whose scene is slow to make is sampled once it shows", async () => {
    const only = (q: string) => runGate({ root: ROOT, page: `${FAULTS}/reduced-collapse.html?slow-scene=2000&${q}`, checks: ["reduced-collapse"], views: ["b"] });
    expect((await only("")).failures).toEqual([expect.stringMatching(EXPECT["reduced-collapse"])]);
    const ok = await only("ok");
    expect([ok.failures, ok.untested]).toEqual([[], []]);
  }, LIMIT_MS);

  it("reduced-collapse: a page or a scene that breaks under reduced motion is a failure, and a view with something still in its place is untested", async () => {
    const calm = (what: string) => runGate({ root: ROOT, page: `${FAULTS}/reduced-collapse.html?ok&calm=${what}`, checks: ["reduced-collapse"] });
    // A page with no stage may have broken or be meant so: the gate cannot tell, and does not pass it.
    expect((await calm("page")).failures).toEqual([expect.stringMatching(/^reduced-collapse: under reduced motion the page makes no stage/)]);
    expect((await calm("fails")).failures).toEqual(['reduced-collapse: under reduced motion the scene of view "b" failed', 'page: the page logged stage-kit: scene "b" failed: planted: no such motion (under reduced motion only)']);
    const view = await calm("view");
    expect(view.failures).toEqual([]);
    expect(view.untested).toContain('untested: reduced-collapse: view "b" was not drawn (mode gone)');
  }, LIMIT_MS);

  it("reduced-collapse: a view that leaves the window while its two pictures are compared is untested, not passed", async () => {
    const r = await runGate({ root: ROOT, page: `${FAULTS}/reduced-collapse.html?ok&above=read1`, checks: ["reduced-collapse"] });
    expect(r.failures).toEqual(nothing("reduced-collapse"));
    expect(r.untested).toContainEqual(expect.stringMatching(/view "a", beat "only": the clock moved on, or the view left the window/));
  }, LIMIT_MS);

  it.each([
    // It comes in the hold after view a's first beat, 1 s long, once that beat's two pictures are read.
    ["after its first beat", "a", "read2"],
    ["as the gate scrolls to it", "b", "scroll"],
  ])("reduced-collapse: a view that something late pushes out of the window %s is brought back", async (_when, view, above) => {
    const r = await runGate({ root: ROOT, page: `${FAULTS}/reduced-collapse.html?ok&two&above=${above}`, checks: ["reduced-collapse"], views: [view] });
    expect(r.failures).toEqual([]);
  }, LIMIT_MS);

  it("reduced-collapse: a beat that never lands within its bound is a failure line", async () => {
    const r = await run(`${FAULTS}/reduced-collapse.html?never`);
    expect(r.failures.filter((l) => l.includes("could not run"))).toEqual([]);
    expect(named(r.failures)).toEqual(["reduced-collapse"]);
    expect(r.failures).toEqual(['reduced-collapse: under reduced motion beat "second" of view "b" did not land within 3.0 s of page time']);
  }, LIMIT_MS);

  it("reduced-collapse: a failing view is still tested, so --views prints the failure and no second views: line", async () => {
    const r = await runGate({ root: ROOT, page: `${FAULTS}/reduced-collapse.html?hold`, checks: ["reduced-collapse"], views: ["b"] });
    expect(r.ok).toBe(false);
    expect(named(r.failures)).toEqual(["reduced-collapse"]);
    expect(r.failures.some((l) => l.startsWith("views:"))).toBe(false);
  }, LIMIT_MS);

  latePages(["reduced-collapse"]);
});
