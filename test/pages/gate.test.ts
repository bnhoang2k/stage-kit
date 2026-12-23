// The gate: the two-view fixture passes every check, and each fault page fails exactly its own check, named by its first word.
// Each case runs every check the gate has on one page (about 20 s). Run it in subsets of four: `-t "no-screen-writes|renderer-hygiene|occluded|swim"`.
import { execFile } from "node:child_process";
import path from "node:path";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";
import { openPage, closeBrowser } from "../../src/checks/harness.ts";
import { serve } from "../../src/checks/serve.ts";
import { CHECKS, GateUsageError, NOT_PAGE_CHECKS, formatReport, runGate } from "../../src/checks/gate.ts";
import type { InputEvent } from "../../src/stage/input-log.ts";

const ROOT = path.resolve(import.meta.dirname, "../..");
const FIX = "test/pages/fixtures";
const FAULTS = `${FIX}/faults`;
const WIRED = CHECKS.map((c) => c.name);

const run = (page: string, checks?: string[]) => runGate({ root: ROOT, page, ...(checks && { checks }) });
/** The check each failure line names: the line's first word, without its colon. */
const named = (failures: string[]): string[] => [...new Set(failures.map((l) => l.split(/[:\s]/)[0] as string))];

describe("the gate", () => {
  it("the two-view fixture passes every check", async () => {
    const r = await run(`${FIX}/two-views.html`);
    expect(r.failures).toEqual([]);
    expect(r.ok).toBe(true);
    expect(r.ran).toEqual(WIRED);
    const lines = formatReport(r);
    expect(lines[0]).toMatch(/^passed \(\d+\.\d s, 17 checks, \d+ n\/a\)$/);
    expect(lines.filter((l) => l.startsWith("kit:"))).toHaveLength(1);
    expect(lines.find((l) => l.startsWith("kit:"))).toContain("views a, b");
    // The fixture's views use the plain finish, so the band check skips them and the kit line names them.
    expect(r.warnings).toEqual([]);
    expect(lines.find((l) => l.startsWith("kit:"))).toContain("plain finish, no grade and so no stock bands: a, b");
    // The fixture has no hand-off, no declared light and no view that enters later, so those checks say so in plain words: n/a, not skipped.
    expect(r.na).toEqual(
      expect.arrayContaining([
        "n/a: endpoint-identity: no hand-off exists at load",
        "n/a: reverse-mirror: no hand-off exists at load",
        "n/a: hdr-headroom: no scene declares a light (SceneDef.lights)",
        "n/a: liveness-parity: runs in the page's own rules test",
      ]),
    );
    expect(formatReport(r).some((l) => l.startsWith("skipped"))).toBe(false);
  }, 140_000);

  it("--headers: the headers option reaches the served page, so an asset that needs a header (a brotli model) loads under the gate", async () => {
    const asked: string[] = [];
    const r = await runGate({
      root: ROOT,
      page: `${FAULTS}/clean.html`,
      checks: ["cue-source"],
      headers: (pathname) => {
        asked.push(pathname);
        return {};
      },
    });
    expect(r.failures).toEqual([]);
    expect(asked).toContain(`/${FAULTS}/clean.html`);
    expect(asked.some((p) => p.startsWith("/dist/"))).toBe(true);
  }, 140_000);

  it("a clean fault-folder page passes with no warning", async () => {
    const r = await run(`${FAULTS}/clean.html`);
    expect(r.failures).toEqual([]);
    expect(r.warnings).toEqual([]);
  }, 140_000);

  it("seek-twice: hashes the stage's canvas, not a page canvas that comes before it in the document", async () => {
    // The page's own canvas is sized at random, so two fresh pages differ there and only there. src: a lazily mounted canvas in a ported website tour.
    const r = await run(`${FAULTS}/canvas-before-stage.html`, ["seek-twice"]);
    expect(r.failures).toEqual([]);
    expect(r.ok).toBe(true);
  }, 140_000);

  it("seek-twice: a hidden view's target counts", async () => {
    // View b's scene draws noise into its target, but its placeholder has opacity 0, so the stage canvas is the same in both pages. Its target is not.
    const r = await run(`${FAULTS}/seek-twice-hidden.html`, ["seek-twice"]);
    expect(r.ok).toBe(false);
    expect(r.failures[0]).toMatch(/^seek-twice: seek\(\d+\) view "b" target differs \(hash [0-9a-f]+ then [0-9a-f]+\)/);
    expect(r.failures.some((l) => l.includes("different pixels"))).toBe(false);
    const clean = await run(`${FAULTS}/clean.html`, ["seek-twice"]);
    expect(clean.failures).toEqual([]);
  }, 140_000);

  it("seek-twice: no bound animation runs on its own clock after a seek", async () => {
    // The open at 0.5 s starts the floor's transition; at 1000 ms it is still in flight, so it must be on the page clock (paused), not running.
    // The fixture's endless script animation (#spin) runs on its own clock by design and must not count.
    const r = await runGate({ root: ROOT, page: `${FIX}/flag-open.html`, checks: ["seek-twice"], seekMs: 1000, log: [{ t: 0.5, kind: "flag", name: "open", v: true }] });
    expect(r.failures).toEqual([]);
    expect(r.ok).toBe(true);
    // The same page with page code that plays the transition again after the seek (it runs its own clock): the check names the element and property.
    const bad = await runGate({ root: ROOT, page: `${FIX}/flag-open.html?unclocked`, checks: ["seek-twice"], seekMs: 1000, log: [{ t: 0.5, kind: "flag", name: "open", v: true }] });
    expect(bad.ok).toBe(false);
    expect(bad.failures).toEqual(["seek-twice: after seek(1000) an animation under a bound element runs on its own clock (div.right, opacity)"]);
  }, 140_000);

  // One case per check. A fault page must fail its own check and no other, with that check's own failure text, and no check may crash.
  const EXPECT: Record<string, RegExp> = {
    "no-screen-writes": /^no-screen-writes: scene "b" drew to the screen's framebuffer/,
    "renderer-hygiene": /^renderer-hygiene: scene "b" broke a rule in render: render/,
    occluded: /^occluded: section#cover paints an opaque background over view "a"/,
    swim: /^swim: the drawn box of view "a" is [\d.]+ px from its placeholder's/,
    "endpoint-identity": /^endpoint-identity: hand-off "crossfade" at p = 1 differs from side B alone by [\d.]+\/255 in view "a"/,
    "reverse-mirror": /^reverse-mirror: hand-off "crossfade" reversed at 0\.3 differs from forward at 0\.7 by [\d.]+\/255 in view "a"/,
    "seek-twice": /^seek-twice: seek\(\d+\) in two fresh pages gave different pixels/,
    "page-seek": /^page-seek: element DIV#cap\. differs after seek\(\d+\) from live play to the same time/,
    "scrub-symmetry": /^scrub-symmetry: view "b" drained back to the end of its first beat differs from a fresh run there by [\d.]+\/255/,
    "hdr-headroom": /^hdr-headroom: view "b" holds 1\.000 at its light \(0\.5, 0\.5\) at the end of beat "first"; the value must be above 1\.0/,
    "first-frame-spike": /^first-frame-spike: 1 new program was built as view "b" came in/,
    "reduced-collapse": /^reduced-collapse: under reduced motion view "b" changed colour by [\d.]+\/255/,
    scheduler: /^scheduler: "a" updated while a hold names it/,
    "own-loop": /^own-loop: \/dist\/test\/pages\/fixtures\/faults\/base\.js called requestAnimationFrame/,
    "cue-source": /^cue-source: cue b\.slide has no src/,
  };
  for (const check of Object.keys(EXPECT)) {
    it(`${check}: its fault page fails ${check} and no other check`, async () => {
      const r = await run(`${FAULTS}/${check}.html`);
      expect(r.failures.filter((l) => l.includes("could not run"))).toEqual([]);
      expect(r.ok).toBe(false);
      expect(named(r.failures)).toEqual([check]);
      expect(r.failures[0]).toMatch(EXPECT[check] as RegExp);
      const lines = formatReport(r);
      expect(lines[0]).toBe(`failed: ${r.failures.length}`);
      expect(lines[1]?.startsWith(`${check}:`)).toBe(true);
    }, 140_000);
  }

  // The same page with nothing planted (`?ok`) passes its own check, and the check really ran (it printed no n/a line).
  for (const check of ["endpoint-identity", "reverse-mirror", "page-seek", "scrub-symmetry", "hdr-headroom", "first-frame-spike", "reduced-collapse"]) {
    it(`${check}: the same page with nothing planted passes ${check} and does not print n/a`, async () => {
      const r = await run(`${FAULTS}/${check}.html?ok`, [check]);
      expect(r.failures).toEqual([]);
      expect(r.ran).toEqual([check]);
      expect(r.na.filter((l) => l.startsWith(`n/a: ${check}:`))).toEqual([]);
    }, 140_000);
  }

  it("page-seek: live play holds for the work a seek holds for, and the seeked page replays the inputs the live page made itself", async () => {
    // ?own: work pending at load shows "loaded" when it lands, then the page sets the value "go" itself, outside a replay only (a lazy
    // section and a film's start). Live play without the hold is at "waiting" when the seek shows "loaded"; a seeked page
    // without the live run's log never sets "go".
    const r = await run(`${FAULTS}/page-seek.html?ok&own`, ["page-seek"]);
    expect(r.failures).toEqual([]);
    expect(r.ran).toEqual(["page-seek"]);
    expect(r.na).toEqual([]);
  }, 140_000);

  it("page-seek: a live page whose clock is held for pending work longer than a frame wait is not a stalled stage", async () => {
    // ?slow: the load-time work takes 16 s, past FRAME_WAIT_MS (15 s). The live play holds the clock for it (as a seek does), so no frame
    // moves the clock meanwhile; the work is pending, so the stage is not stalled (a heavy section's floor build in a logged run).
    const r = await run(`${FAULTS}/page-seek.html?ok&own&slow`, ["page-seek"]);
    expect(r.failures).toEqual([]);
    expect(r.ran).toEqual(["page-seek"]);
  }, 140_000);

  it("page-seek --all: every differing element at every moment, one line each; without it, the first only; the verdict is the same", async () => {
    // ?two: #cap and #own both show a counter off their own timer, so they differ after every seek.
    const first = await runGate({ root: ROOT, page: `${FAULTS}/page-seek.html?two`, checks: ["page-seek"] });
    expect(first.ok).toBe(false);
    expect(first.failures).toHaveLength(1);
    const all = await runGate({ root: ROOT, page: `${FAULTS}/page-seek.html?two`, checks: ["page-seek"], all: true });
    expect(all.ok).toBe(false);
    for (const l of all.failures) expect(l).toMatch(/^page-seek: element DIV#(cap|own)\. differs after seek\(\d+\) from live play to the same time/);
    const at = (l: string): string => /seek\((\d+)\)/.exec(l)?.[1] ?? "";
    const moments = [...new Set(all.failures.map(at))];
    expect(moments.length).toBeGreaterThanOrEqual(2);
    // Every moment lists both elements, in moment order.
    for (const m of moments) expect(all.failures.filter((l) => at(l) === m).map((l) => l.split(" ")[2])).toEqual(["DIV#cap.", "DIV#own."]);
    expect(moments.map(Number)).toEqual([...moments.map(Number)].sort((a, b) => a - b));
  }, 140_000);

  it("scrub-symmetry: a view below the first window is still scrubbed, and --views limits a per-view check to the views named", async () => {
    // View b sits at 2400 px, outside the 720 px window: it is read through a window as tall as the page.
    const far = await run(`${FAULTS}/scrub-symmetry.html?far`, ["scrub-symmetry"]);
    expect(far.warnings).toEqual([]);
    expect(far.failures).toHaveLength(1);
    expect(far.failures[0]).toMatch(/^scrub-symmetry: view "b" drained back/);
    // --views a: only view a is looked at, and it is clean.
    const onlyA = await runGate({ root: ROOT, page: `${FAULTS}/scrub-symmetry.html?far`, checks: ["scrub-symmetry"], views: ["a"] });
    expect(onlyA.failures).toEqual([]);
    // The opaque section covers view a only: --views b passes, --views a fails.
    const b = await runGate({ root: ROOT, page: `${FAULTS}/occluded.html`, checks: ["occluded"], views: ["b"] });
    expect(b.failures).toEqual([]);
    const a = await runGate({ root: ROOT, page: `${FAULTS}/occluded.html`, checks: ["occluded"], views: ["a"] });
    expect(a.failures).toEqual(['occluded: section#cover paints an opaque background over view "a"']);
  }, 140_000);

  it("scrub-symmetry: a view whose beats are all cuts (step beats of length 0) is scrubbed, and a back that does not restore fails", async () => {
    // ?cut: view b's two beats are step beats of dur 0; its scene glides to its beat on the frame's dt. The planted one keeps the tint after the back.
    const bad = await run(`${FAULTS}/scrub-symmetry.html?cut`, ["scrub-symmetry"]);
    expect(bad.warnings).toEqual([]);
    expect(bad.failures).toHaveLength(1);
    expect(bad.failures[0]).toMatch(/^scrub-symmetry: view "b" drained back to the end of its first beat differs from a fresh run there by [\d.]+\/255/);
    // Nothing planted: the cut out and the cut back, once the glide has come to rest, equal a fresh run; view b was tested, not left out.
    const ok = await runGate({ root: ROOT, page: `${FAULTS}/scrub-symmetry.html?cut&ok`, checks: ["scrub-symmetry"], views: ["b"] });
    expect(ok.failures).toEqual([]);
    expect(ok.warnings).toEqual([]);
    expect(ok.na).toEqual([]);
  }, 140_000);

  it("scrub-symmetry: a cut trip is compared once the view says it rests (same or rest), not after a fixed time", async () => {
    const only = (q: string): Promise<{ failures: string[]; warnings: string[]; na: unknown }> => runGate({ root: ROOT, page: `${FAULTS}/scrub-symmetry.html?${q}`, checks: ["scrub-symmetry"], views: ["b"] }) as never;
    // A glide of about 2 s after the cut back, answering nothing until it has settled, then `same`: compared at rest, equal.
    const spring = await only("cut&spring&ok");
    expect(spring.failures).toEqual([]);
    expect(spring.warnings).toEqual([]);
    // Never rests: red, named, with the bound.
    const never = await only("cut&never&ok");
    expect(never.failures).toEqual(['scrub-symmetry: view "b" did not rest for 3 frames by 10 s after the cut back']);
    // Answers `rest` and sways on the scene clock: the sway is the same in both runs at one page time, so it is equal.
    const sway = await only("cut&sway&ok");
    expect(sway.failures).toEqual([]);
    expect(sway.warnings).toEqual([]);
    // Says `rest` while the glide still settles: the check trusts the word, compares `REST_FRAMES` frames after the cut back (never before it) and reads the difference.
    const lie = await only("cut&lie&ok");
    expect(lie.failures).toHaveLength(1);
    expect(lie.failures[0]).toMatch(/^scrub-symmetry: view "b" drained back to the end of its first beat differs from a fresh run there by [\d.]+\/255/);
    // Says `rest` on every frame, across the cut: its restSince is from before the cut, but the compare still comes after the cut back. Planted (the latch stays) it is red; nothing planted it is green.
    const forever = await only("cut&forever");
    expect(forever.failures).toHaveLength(1);
    expect(forever.failures[0]).toMatch(/^scrub-symmetry: view "b" drained back to the end of its first beat differs from a fresh run there by [\d.]+\/255/);
    const foreverOk = await only("cut&forever&ok");
    expect(foreverOk.failures).toEqual([]);
  }, 140_000);

  it("first-frame-spike: a heavy synchronous loop on the first update fails by the time line only (no program line)", async () => {
    const r = await run(`${FAULTS}/first-frame-spike.html?slow`);
    expect(r.failures.filter((l) => l.includes("could not run"))).toEqual([]);
    expect(named(r.failures)).toEqual(["first-frame-spike"]);
    expect(r.failures).toHaveLength(1);
    expect(r.failures[0]).toMatch(/^first-frame-spike: the first frame after view "b" entered took [\d.]+ ms, not under 3 times the steady frame the stage drew after it/);
  }, 140_000);

  it("first-frame-spike: the quiet spot sits below the drawn band, so the planted slow first update still fails with a margin over half a window", async () => {
    // margin 600 is a test value only: over half of any gate window up to 1199 px tall, and under the PARK_SCREENS bound.
    const r = await runGate({ root: ROOT, page: `${FAULTS}/first-frame-spike.html?slow&margin=600`, checks: ["first-frame-spike"] });
    // The slow first update must land when the view enters, not at the quiet spot: a quiet spot inside the band would hide the spike.
    // Warm-up measures "near" from the drawn band, so the quiet spot (half a window below the band) warms the view: no program-build line, only
    // the planted slow update's time line.
    expect(r.failures).toEqual([expect.stringMatching(/^first-frame-spike: the first frame after view "b" entered took [\d.]+ ms, not under 3 times the steady frame the stage drew after it/)]);
  }, 140_000);

  it("first-frame-spike: a hand-off run made at load on a late view passes with `arriving` and fails by a program count without it", async () => {
    // The page has a run owning view b at load and a material used only in b. Warm-up must compile it while the view is owned.
    const ok = await run(`${FAULTS}/handoff-at-load.html`, ["first-frame-spike"]);
    expect(ok.failures).toEqual([]);
    expect(ok.na.filter((l) => l.startsWith("n/a: first-frame-spike"))).toEqual([]);
    const bad = await run(`${FAULTS}/handoff-at-load.html?noarriving`, ["first-frame-spike"]);
    expect(bad.failures.filter((l) => l.includes("could not run"))).toEqual([]);
    expect(bad.failures[0]).toMatch(/^first-frame-spike: \d+ new programs? (was|were) built as view "b" came in/);
  }, 140_000);

  it("a page still loading when the stage exists is waited for: its hand-off is tested, not called n/a", async () => {
    const r = await run(`${FAULTS}/handoff-at-load.html?slow`, ["endpoint-identity", "reverse-mirror", "stock-drift"]);
    expect(r.failures).toEqual([]);
    expect(r.na).toEqual([]);
    expect(r.untested).toEqual([]);
  }, 140_000);

  // ?late: the fault page makes its views only when a logged input sets the stage value "open" (as the floors of a heavy scroll-driven section open). Each check
  // that tests a named view must play the log first and find the planted fault in that view: not n/a, and no "views:" line. The log scrolls the
  // views into the window, opens them, and steps view b once its first beat has landed (scrub-symmetry needs a logged step).
  const LATE_LOG = [
    { t: 0.2, kind: "scroll", y: 400 },
    { t: 0.5, kind: "value", name: "open", value: "on" },
    { t: 1.6, kind: "step", owner: "b" },
  ] as InputEvent[];
  for (const check of ["seek-twice", "renderer-hygiene", "hdr-headroom", "no-screen-writes", "swim", "reduced-collapse", "scrub-symmetry"]) {
    it(`--log: ${check} tests a view a logged input opens, and finds its fault there`, async () => {
      const view = check === "swim" ? "a" : "b";
      const r = await runGate({ root: ROOT, page: `${FAULTS}/${check}.html?late`, checks: [check], views: [view], log: LATE_LOG });
      expect(r.failures.filter((l) => l.startsWith("views:"))).toEqual([]);
      expect(r.na).toEqual([]);
      expect(named(r.failures)).toEqual([check]);
      expect(r.failures[0]).toMatch(EXPECT[check] as RegExp);
    }, 140_000);
  }

  // ?held: the views are listed at load but held until the logged input opens them (as the floors of a heavy scroll-driven section are built at warm-up and held
  // until a floor value opens them). A live check must walk the page from the input moment at which the view is first exercised, not the one at
  // which it is first listed: there it is held, so the check would test nothing of it.
  for (const check of ["renderer-hygiene", "no-screen-writes"]) {
    it(`--log: ${check} tests a view listed at load and held until a logged input opens it`, async () => {
      const r = await runGate({ root: ROOT, page: `${FAULTS}/${check}.html?held`, checks: [check], views: ["b"], log: LATE_LOG });
      expect(r.failures.filter((l) => l.startsWith("views:"))).toEqual([]);
      expect(named(r.failures)).toEqual([check]);
      expect(r.failures[0]).toMatch(EXPECT[check] as RegExp);
    }, 140_000);
  }

  it("reduced-collapse: a scene that moves only during an earlier beat's hold fails, naming that beat; the same two-beat page with nothing planted passes", async () => {
    const r = await run(`${FAULTS}/reduced-collapse.html?hold`);
    expect(r.failures.filter((l) => l.includes("could not run"))).toEqual([]);
    expect(named(r.failures)).toEqual(["reduced-collapse"]);
    expect(r.failures[0]).toMatch(/^reduced-collapse: under reduced motion view "b" changed colour by [\d.]+\/255 at \(\d+, \d+\) over 0\.5 s after beat "first" landed/);
    const ok = await run(`${FAULTS}/reduced-collapse.html?ok&two`, ["reduced-collapse"]);
    expect(ok.failures).toEqual([]);
  }, 140_000);

  it("reduced-collapse: a beat that never lands within its bound is a failure line", async () => {
    const r = await run(`${FAULTS}/reduced-collapse.html?never`);
    expect(r.failures.filter((l) => l.includes("could not run"))).toEqual([]);
    expect(named(r.failures)).toEqual(["reduced-collapse"]);
    expect(r.failures).toEqual(['reduced-collapse: under reduced motion beat "second" of view "b" did not land within 3.0 s of page time']);
  }, 140_000);

  it("reduced-collapse: a failing view is still tested, so --views prints the failure and no second views: line", async () => {
    const r = await runGate({ root: ROOT, page: `${FAULTS}/reduced-collapse.html?hold`, checks: ["reduced-collapse"], views: ["b"] });
    expect(r.ok).toBe(false);
    expect(named(r.failures)).toEqual(["reduced-collapse"]);
    expect(r.failures.some((l) => l.startsWith("views:"))).toBe(false);
  }, 140_000);

  it("--views: a per-view check's n/a tests no view, so hdr-headroom's n/a fails a named view the same way scrub-symmetry's does", async () => {
    // The two-view fixture declares no light and has one beat per view: both checks answer n/a. AGENTS.md lists both as per-view checks, and a
    // named view that no asked per-view check tested fails the run, whichever of them answered n/a.
    for (const check of ["hdr-headroom", "scrub-symmetry"]) {
      const r = await runGate({ root: ROOT, page: `${FIX}/two-views.html`, checks: [check], views: ["a"] });
      expect(r.na).toHaveLength(1);
      expect(r.na[0]).toMatch(new RegExp(`^n/a: ${check}: `));
      expect(r.failures).toEqual([`views: --views names "a", but no asked check tested it (${check} each reported n/a or never listed it); pass --log with a recorded input log that reaches and opens it`]);
    }
  }, 140_000);

  it("--views: a view name the page never makes fails the run instead of passing with nothing tested", async () => {
    const r = await runGate({ root: ROOT, page: `${FIX}/two-views.html`, checks: ["stock-drift"], views: ["a", "nope"] });
    expect(r.ok).toBe(false);
    expect(r.failures).toEqual(['views: --views names "nope", but no view "nope" appeared on a walk from top to bottom, so the per-view checks tested nothing for it']);
  }, 140_000);

  it("--views: stock-drift looks only at the views named; hdr-headroom warns about a light in a beat that is never played", async () => {
    const clean = await runGate({ root: ROOT, page: `${FAULTS}/stock-drift.html`, checks: ["stock-drift"], views: ["a"] });
    expect(clean.failures).toEqual([]);
    expect(clean.warnings).toEqual([]);
    const bad = await runGate({ root: ROOT, page: `${FAULTS}/stock-drift.html`, checks: ["stock-drift"], views: ["b"] });
    expect(bad.failures).toHaveLength(1);
    expect(bad.failures[0]).toMatch(/^stock-drift: scene "b": grain = 0\.12/);
    const ghost = await runGate({ root: ROOT, page: `${FAULTS}/hdr-headroom.html?ok&ghost`, checks: ["hdr-headroom"] });
    expect(ghost.failures).toEqual([]);
    expect(ghost.warnings).toEqual(['warning: hdr-headroom: view "b" light (0.8, 0.8) is lit in beat(s) "nope", which the sheet never plays by itself, so it was not read']);
  }, 140_000);

  it("a view a check never looked at is named: stock-drift on a page whose two views stay held prints both untested, on the first line too", async () => {
    const r = await run(`${FAULTS}/stock-drift.html?held`, ["stock-drift"]);
    expect(r.failures).toEqual([]);
    expect(r.untested).toEqual(['untested: stock-drift: view "a"', 'untested: stock-drift: view "b"']);
    const lines = formatReport(r);
    expect(lines[0]).toMatch(/^passed \(\d+\.\d s, 1 checks, 2 untested\)$/);
    expect(lines).toContain('untested: stock-drift: view "b"');
  }, 140_000);

  it("a page on which nothing of the stage ever shows fails instead of passing with nothing looked at", async () => {
    const r = await run(`${FAULTS}/empty.html`, ["renderer-hygiene"]);
    expect(named(r.failures)).toEqual(["page"]);
    expect(r.ok).toBe(false);
  }, 140_000);

  it("swim: a fault far down a page that scrolls smoothly is reached", async () => {
    const r = await run(`${FAULTS}/swim.html?deep`, ["swim"]);
    expect(named(r.failures)).toEqual(["swim"]);
    expect(r.untested).toEqual([]);
  }, 140_000);

  it("scheduler: more heavy scenes updating than maxHeavy fails scheduler and nothing else", async () => {
    const r = await run(`${FAULTS}/scheduler-max-heavy.html`);
    expect(r.failures.filter((l) => l.includes("could not run"))).toEqual([]);
    expect(named(r.failures)).toEqual(["scheduler"]);
    expect(r.failures[0]).toMatch(/^scheduler: 2 heavy participants updated in one frame \(a, b\); maxHeavy is 1/);
  }, 140_000);

  it("swim: a CSS-animated placeholder passes, and an opacity read one frame late fails with the opacity named", async () => {
    const ok = await run(`${FAULTS}/css-animated.html`, ["swim"]);
    expect(ok.failures).toEqual([]);
    const stale = await run(`${FAULTS}/css-animated.html?stale`, ["swim"]);
    expect(stale.failures).toHaveLength(1);
    expect(stale.failures[0]).toMatch(/^swim: the drawn opacity of view "a" is [\d.]+ from its placeholder's/);
  }, 140_000);

  it("occluded: an overlay with a half-transparent oklab() background passes, and an opaque oklab() one fails", async () => {
    const ok = await run(`${FAULTS}/translucent-overlay.html`, ["occluded"]);
    expect(ok.failures).toEqual([]);
    const bad = await run(`${FAULTS}/opaque-oklab-overlay.html`, ["occluded"]);
    expect(bad.failures).toEqual(['occluded: section#veil paints an opaque background over view "a"']);
  }, 140_000);

  it("rest: a page that comes to rest passes with no n/a (its stage runs no frame and draws nothing in the second after); one that never rests prints n/a", async () => {
    const ok = await run(`${FIX}/idle.html`, ["rest"]);
    expect(ok.failures).toEqual([]);
    expect(ok.ran).toEqual(["rest"]);
    expect(ok.na.filter((l) => l.startsWith("n/a: rest:"))).toEqual([]);
    const sway = await run(`${FIX}/idle.html?sway`, ["rest"]);
    expect(sway.failures).toEqual([]);
    expect(sway.na).toContain('n/a: rest: the page did not come to rest within 15 s (view "a" answers rest (it moves on its clock))');
  }, 140_000);

  it("a stage that stops drawing is a named failure after the bound, not a hang", async () => {
    const r = await run(`${FAULTS}/stalls.html`, ["swim"]);
    expect(r.failures).toEqual(["swim: the stage drew no frame for 15 s"]);
  }, 140_000);

  it("a check that never ends fails by the gate's bound, naming the work its pages still had pending, and the gate stops there", async () => {
    // The fixture registers work at load that never settles; the log's scroll makes reach wait on it in live play, where no guard drops it
    // (a floor run in a ported website tour that printed nothing for 4 h 40 min). The race is this test's own bound, so a hang fails by assertion.
    const LIMIT_MS = 8_000;
    const r = await Promise.race([
      runGate({ root: ROOT, page: `${FIX}/pending.html?stuck`, checks: ["seek-twice", "page-seek"], seekMs: 500, log: [{ t: 0.1, kind: "scroll", y: 200 }], checkLimitMs: LIMIT_MS }),
      new Promise<null>((res) => setTimeout(() => res(null), LIMIT_MS + 40_000)),
    ]);
    expect(r, "the gate ran past its own bound").not.toBeNull();
    expect(r?.failures).toEqual([
      expect.stringMatching(/^seek-twice: did not finish in 8 s \(the gate's bound for one check, --check-limit-s\); the gate stopped here\. Open pages then: page clock [\d.]+ s, pending "fixture stuck"$/),
      "page-seek: not run: the gate stopped when a check passed its bound",
    ]);
    expect(r?.ran).toEqual(["seek-twice"]);
  });

  it("an empty run is a usage error: --checks with no names, or only checks the gate does not run", async () => {
    await expect(run(`${FAULTS}/clean.html`, [])).rejects.toBeInstanceOf(GateUsageError);
    await expect(run(`${FAULTS}/clean.html`, ["liveness-parity"])).rejects.toBeInstanceOf(GateUsageError);
  });

  it("a malformed stage-exempt.json is a usage error that names the file", async () => {
    await expect(run(`${FAULTS}/bad-exempt/index.html`)).rejects.toThrow(/stage-exempt\.json is not valid JSON/);
    await expect(run(`${FAULTS}/bad-exempt/index.html`)).rejects.toBeInstanceOf(GateUsageError);
  });

  it("stock-drift: grain 0.12 on one scene fails the gate and names the scene", async () => {
    const r = await run(`${FAULTS}/stock-drift.html`);
    expect(r.ok).toBe(false);
    expect(r.failures).toEqual([expect.stringMatching(/^stock-drift: scene "b": grain = 0\.12, outside 0\.016 to 0\.035$/)]);
    expect(r.warnings).toEqual([]);
  }, 140_000);

  it("own-loop names the caller's file, and the same page passes when its timer file is on stage-exempt.json (the gate prints the exemption)", async () => {
    const bare = await run(`${FAULTS}/tween-unlisted.html`, ["own-loop"]);
    expect(bare.failures).toHaveLength(1);
    expect(bare.failures[0]).toContain("/faults/exempt/tween.js called setTimeout");
    const listed = await run(`${FAULTS}/exempt/index.html`, ["own-loop"]);
    expect(listed.failures).toEqual([]);
    expect(listed.exempt).toEqual(["exempt: exempt/tween.js: a DOM-only caption tween that touches no scene"]);
    expect(formatReport(listed)).toContain("exempt: exempt/tween.js: a DOM-only caption tween that touches no scene");
  }, 140_000);

  it("own-loop, static: each unmarked use in a source folder fails with its file and line; markers, comments and exempt files pass", async () => {
    const bad = await runGate({ root: ROOT, source: `${FAULTS}/source-bad` });
    expect(bad.ok).toBe(false);
    expect(bad.failures.map((l) => l.replace(/ with no .*/, ""))).toEqual([
      "own-loop: scene.js:4 uses new WebGLRenderer",
      "own-loop: scene.js:5 uses performance.now",
      "own-loop: scene.js:6 uses setInterval",
      "own-loop: scene.js:7 uses requestAnimationFrame",
      "own-loop: scene.js:8 uses setTimeout",
      "own-loop: scene.js:8 uses Date.now",
    ]);
    const ok = await runGate({ root: ROOT, source: `${FAULTS}/source-ok` });
    expect(ok.failures).toEqual([]);
    expect(ok.exempt).toEqual(["exempt: tween.js: a DOM-only fade outside any scene"]);
  });

  it("--source may be given more than once: every folder named is scanned, none is dropped", async () => {
    const exec = promisify(execFile);
    const cli = path.join(ROOT, "dist/src/cli/stage-kit.js");
    // the bad folder first: a gate that kept only the last --source would scan the clean one alone and pass
    const both = await exec("node", [cli, "gate", "--source", `${FAULTS}/source-bad`, "--source", `${FAULTS}/source-ok`, "--checks", "own-loop"], { cwd: ROOT }).catch((e: { code: number; stdout: string }) => e);
    expect((both as { code: number }).code, (both as { stdout: string }).stdout).toBe(1);
    const lines = (both as { stdout: string }).stdout.split("\n");
    expect(lines[0]).toBe("failed: 6");
    expect(lines.slice(1, 7).map((l) => l.replace(/ with no .*/, ""))).toEqual([
      `own-loop: ${FAULTS}/source-bad/scene.js:4 uses new WebGLRenderer`,
      `own-loop: ${FAULTS}/source-bad/scene.js:5 uses performance.now`,
      `own-loop: ${FAULTS}/source-bad/scene.js:6 uses setInterval`,
      `own-loop: ${FAULTS}/source-bad/scene.js:7 uses requestAnimationFrame`,
      `own-loop: ${FAULTS}/source-bad/scene.js:8 uses setTimeout`,
      `own-loop: ${FAULTS}/source-bad/scene.js:8 uses Date.now`,
    ]);
    // the clean folder's exemption is read too: both folders were opened
    expect((both as { stdout: string }).stdout).toContain("exempt: tween.js: a DOM-only fade outside any scene");
  }, 60_000);

  it("a scheduler passed to createStage is the one the stage calls", async () => {
    const server = await serve(ROOT);
    try {
      const h = await openPage(`${server.url}/${FAULTS}/scheduler.html?stage-test&headless`);
      try {
        await h.page.waitForFunction("window.__stage !== undefined", undefined, { timeout: 15_000, polling: 100 });
        const calls = await h.page.evaluate(() => (window as unknown as { __calls: string[] }).__calls);
        expect(calls).toEqual(["register a", "register b"]);
      } finally {
        await h.close();
      }
    } finally {
      await closeBrowser();
      await server.close();
    }
  }, 60_000);

  it("--checks runs only the checks named, and prints a check that runs elsewhere as n/a with its reason, not as skipped", async () => {
    const r = await run(`${FAULTS}/clean.html`, ["cue-source", "liveness-parity"]);
    expect(r.ran).toEqual(["cue-source"]);
    expect(r.na).toEqual([`n/a: liveness-parity: ${NOT_PAGE_CHECKS["liveness-parity"]}`]);
    await expect(run(`${FAULTS}/clean.html`, ["no-such-check"])).rejects.toBeInstanceOf(GateUsageError);
  }, 60_000);

  it("the command prints failed: <n> with one line per failure and exits 1; a passing page exits 0; a bad check name exits 2", async () => {
    const exec = promisify(execFile);
    const cli = path.join(ROOT, "dist/src/cli/stage-kit.js");
    const fail = await exec("node", [cli, "gate", `${FAULTS}/cue-source.html`, "--checks", "cue-source"], { cwd: ROOT }).catch((e: { code: number; stdout: string }) => e);
    expect((fail as { code: number }).code).toBe(1);
    const lines = (fail as { stdout: string }).stdout.split("\n");
    expect(lines[0]).toBe("failed: 1");
    expect(lines[1]).toMatch(/^cue-source: cue b\.slide has no src/);
    const pass = await exec("node", [cli, "gate", `${FAULTS}/clean.html`, "--checks", "cue-source"], { cwd: ROOT });
    expect(pass.stdout.split("\n")[0]).toMatch(/^passed \(\d+\.\d s, 1 checks\)$/);
    const bad = await exec("node", [cli, "gate", `${FAULTS}/clean.html`, "--checks", "nope"], { cwd: ROOT }).catch((e: { code: number }) => e);
    expect((bad as { code: number }).code).toBe(2);
  }, 120_000);
});
