// The gate's checks that watch the live page: those that share its one walk from top to bottom, `swim` and `rest`.
import { afterAll, describe, expect, it } from "vitest";
import { closeBrowser, openPage } from "../../src/checks/harness.ts";
import { serve } from "../../src/checks/serve.ts";
import type { Check, GateCtx } from "../../src/checks/check.ts";
import { check as swim } from "../../src/checks/swim.ts";
import type { InputEvent } from "../../src/stage/input-log.ts";
import { EXPECT, FAULTS, FIX, LATE_LOG, LIMIT_MS, ROOT, faultPages, latePages, named, nothing, run } from "./gate-run.ts";
import { runGate } from "../../src/checks/gate.ts";

afterAll(closeBrowser);

describe("the gate: the live page", () => {
  faultPages("gate-walk");

  it("swim: a fault far down a page that scrolls smoothly is reached", async () => {
    const r = await run(`${FAULTS}/swim.html?deep`, ["swim"]);
    expect(named(r.failures)).toEqual(["swim"]);
    expect(r.untested).toEqual([]);
  }, LIMIT_MS);

  it("swim: a CSS-animated placeholder passes, and an opacity read one frame late fails with the opacity named", async () => {
    const ok = await run(`${FAULTS}/css-animated.html`, ["swim"]);
    expect(ok.failures).toEqual([]);
    const stale = await run(`${FAULTS}/css-animated.html?stale`, ["swim"]);
    expect(stale.failures).toHaveLength(1);
    expect(stale.failures[0]).toMatch(/^swim: the drawn opacity of view "a" is [\d.]+ from its placeholder's/);
  }, LIMIT_MS);

  it("occluded: a cover that is not over what the page shows is none, and one that is fails wherever it stands", async () => {
    // Nothing covered: view a at opacity 0 (looked at by nobody, so untested), the cover clipped away, the cover under the canvas, a small element whose
    // pseudo-element lies over the view. Behind an open modal dialog nothing can be told, so the views are untested, covered or not. And the page is as it was after each look (?tidy: one that finds a trace of the last look is covered).
    const at = (q: string) => run(`${FAULTS}/occluded.html?${q}`, ["occluded"]);
    const hidden = await at("hidden");
    expect([hidden.failures, hidden.untested]).toEqual([[], ['untested: occluded: view "a"']]);
    for (const q of ["note", "note=cover"]) {
      const r = await at(q);
      expect([q, r.failures, r.untested]).toEqual([q, nothing("occluded"), ['untested: occluded: view "a"', 'untested: occluded: view "b"']]);
    }
    for (const q of ["clipped", "behind", "link", "tidy"]) {
      const r = await at(q);
      expect([q, r.failures, r.untested]).toEqual([q, [], []]);
    }
    for (const q of ["raised", "strip", "through", "inert", "through=own"]) expect([q, (await at(q)).failures]).toEqual([q, ['occluded: section#cover paints an opaque background over view "a"']]);
    expect((await at("through=firm")).failures).toEqual(['occluded: section#cover.firm paints an opaque background over view "a"']);
  }, LIMIT_MS);

  it("occluded: an overlay with a half-transparent oklab() background passes, and an opaque oklab() one fails", async () => {
    const ok = await run(`${FAULTS}/translucent-overlay.html`, ["occluded"]);
    expect(ok.failures).toEqual([]);
    const bad = await run(`${FAULTS}/opaque-oklab-overlay.html`, ["occluded"]);
    expect(bad.failures).toEqual(['occluded: section#veil paints an opaque background over view "a"']);
  }, LIMIT_MS);

  it("stock-drift: a grade out of its bands at the top of the page fails, though it is right at the bottom", async () => {
    const r = await run(`${FAULTS}/stock-drift.html?top`, ["stock-drift"]);
    expect(r.failures).toEqual([expect.stringMatching(EXPECT["stock-drift"])]);
  }, LIMIT_MS);

  it("the walk reaches what a page adds as it is scrolled, and a page with no end is a named failure", async () => {
    const r = await run(`${FAULTS}/renderer-hygiene.html?grows`, ["renderer-hygiene"]);
    expect(named(r.failures)).toEqual(["renderer-hygiene"]);
    expect(r.failures[0]).toMatch(EXPECT["renderer-hygiene"]);
    const endless = await run(`${FAULTS}/clean.html?endless`, ["renderer-hygiene"]);
    expect(endless.failures).toEqual([expect.stringMatching(/^renderer-hygiene: could not run: the page still grew after 200 stops past its first height \(now \d+ px\): a page with no end cannot be walked$/)]);
  }, LIMIT_MS);

  it("--log: a live check looks at what the log's last input does, on a page with no view too", async () => {
    const r = await runGate({ root: ROOT, page: `${FAULTS}/players-only.html`, checks: ["own-loop"], log: [{ t: 0.3, kind: "value", name: "go", value: "on" }] as InputEvent[] });
    expect(r.failures).toEqual([expect.stringMatching(/^own-loop: .*\/players-only\.html called setInterval \(1 time\)/)]);
  }, LIMIT_MS);

  // ?held: the views are listed at load but held until the logged input opens them (as the floors of a heavy scroll-driven section are built at warm-up and held
  // until a floor value opens them). A live check must walk the page from the input moment at which the view is first exercised, not the one at
  // which it is first listed: there it is held, so the check would test nothing of it.
  for (const check of ["renderer-hygiene", "no-screen-writes"] as const) {
    it(`--log: ${check} tests a view listed at load and held until a logged input opens it`, async () => {
      const r = await runGate({ root: ROOT, page: `${FAULTS}/${check}.html?held`, checks: [check], views: ["b"], log: LATE_LOG });
      expect(r.failures.filter((l) => l.startsWith("views:"))).toEqual([]);
      expect(named(r.failures)).toEqual([check]);
      expect(r.failures[0]).toMatch(EXPECT[check]);
    }, LIMIT_MS);
  }

  it("rest: a page that comes to rest passes with no n/a (its stage runs no frame and draws nothing in the second after); one that never rests prints n/a", async () => {
    const ok = await run(`${FIX}/idle.html`, ["rest"]);
    expect(ok.failures).toEqual([]);
    expect(ok.ran).toEqual(["rest"]);
    expect(ok.na.filter((l) => l.startsWith("n/a: rest:"))).toEqual([]);
    const sway = await run(`${FIX}/idle.html?sway`, ["rest"]);
    expect(sway.failures).toEqual(nothing("rest"));
    expect(sway.na).toContain('n/a: rest: the page did not come to rest within 15 s (view "a" answers rest (it moves on its clock))');
  }, LIMIT_MS);

  it("rest: a page that keeps waking its stage once it is at rest fails by the frames the stage ran", async () => {
    const r = await run(`${FAULTS}/rest.html?wakes`, ["rest"]);
    expect(r.failures).toEqual([expect.stringMatching(/^rest: the page came to rest at [\d.]+ s, and in the second after it the stage ran [1-9]\d* frames? and made \d+ draw calls?; at rest it must run none$/)]);
  }, LIMIT_MS);

  it("swim: a page at rest passes: a scroll wakes the stage, and the look before it has drawn again compares nothing", async () => {
    const server = await serve(ROOT);
    try {
      const h = await openPage(`${server.url}/${FIX}/idle.html?stage-test&headless`);
      await h.page.waitForFunction("window.__stage?.state().asleep === true", undefined, { timeout: 15_000, polling: 100 });
      const f = await (swim as Extract<Check, { run: unknown }>).run({ stops: async () => [null], openAt: async () => h, views: null } as unknown as GateCtx);
      expect(f).toEqual({ failures: [], tested: ["a"] });
    } finally {
      await server.close();
    }
  }, 60_000);

  latePages(["renderer-hygiene", "no-screen-writes", "swim"]);

  it("the walk looks at a hand-off's quarter points: a rule broken only in its second half fails", async () => {
    const r = await run(`${FAULTS}/renderer-hygiene.html?handoff=30`, ["renderer-hygiene"]);
    expect(r.failures[0]).toMatch(/^renderer-hygiene: scene "\w+" broke a rule in render: render/);
    const ok = await run(`${FAULTS}/renderer-hygiene.html?handoff=30&ok`);
    expect(ok.failures).toEqual([]);
  }, LIMIT_MS);

  it("a check that throws while it watches the walk fails alone: the others that watch it look at every stop", async () => {
    const r = await run(`${FAULTS}/stock-drift.html?nopoint`);
    expect(r.failures).toEqual([expect.stringMatching(/^occluded: could not run: .*planted: no answer/), expect.stringMatching(EXPECT["stock-drift"])]);
  }, LIMIT_MS);

  it("rest: a hand-off that outlasts the wait is taken to its end, and the page is judged there", async () => {
    const ok = await run(`${FAULTS}/rest.html?ok&handoff=60`, ["rest"]);
    expect([ok.failures, ok.na]).toEqual([[], []]);
    const bad = await run(`${FAULTS}/rest.html?handoff=60`, ["rest"]);
    expect(bad.failures).toEqual([expect.stringMatching(EXPECT.rest)]);
  }, LIMIT_MS);

  it("rest: an element that turns without end away from the views does not keep the page from being judged", async () => {
    const ok = await run(`${FAULTS}/rest.html?ok&spinner`, ["rest"]);
    expect([ok.failures, ok.na]).toEqual([[], []]);
    const bad = await run(`${FAULTS}/rest.html?spinner`, ["rest"]);
    expect(bad.failures).toEqual([expect.stringMatching(EXPECT.rest)]);
  }, LIMIT_MS);
});
