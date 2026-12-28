// The gate's checks that replay the page: `seek-twice`, `page-seek` and `scrub-symmetry`.
import { afterAll, describe, expect, it } from "vitest";
import { closeBrowser } from "../../src/checks/harness.ts";
import { runGate } from "../../src/checks/gate.ts";
import { EXPECT, FAULTS, FIX, LIMIT_MS, ROOT, faultPages, latePages, named, run } from "./gate-run.ts";

afterAll(closeBrowser);

describe("the gate: replays and the page clock", () => {
  faultPages("gate-seek");

  it("seek-twice: hashes the stage's canvas, not a page canvas that comes before it in the document", async () => {
    // The page's own canvas is sized at random, so two fresh pages differ there and only there. src: a lazily mounted canvas in a ported website tour.
    const r = await run(`${FAULTS}/canvas-before-stage.html`, ["seek-twice"]);
    expect(r.failures).toEqual([]);
    expect(r.ok).toBe(true);
  }, LIMIT_MS);

  it("seek-twice: a hidden view's target counts", async () => {
    // View b's scene draws noise into its target, but its placeholder has opacity 0, so the stage canvas is the same in both pages. Its target is not.
    const r = await run(`${FAULTS}/seek-twice-hidden.html`, ["seek-twice"]);
    expect(r.ok).toBe(false);
    expect(r.failures[0]).toMatch(/^seek-twice: seek\(\d+\) view "b" target differs \(hash [0-9a-f]+ then [0-9a-f]+\)/);
    expect(r.failures.some((l) => l.includes("different pixels"))).toBe(false);
    const clean = await run(`${FAULTS}/clean.html`, ["seek-twice"]);
    expect(clean.failures).toEqual([]);
  }, LIMIT_MS);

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
  }, LIMIT_MS);

  it("page-seek: live play holds for the work a seek holds for, and the seeked page replays the inputs the live page made itself", async () => {
    // ?own: work pending at load shows "loaded" when it lands, then the page sets the value "go" itself, outside a replay only (a lazy
    // section and a film's start). Live play without the hold is at "waiting" when the seek shows "loaded"; a seeked page
    // without the live run's log never sets "go".
    const r = await run(`${FAULTS}/page-seek.html?ok&own`, ["page-seek"]);
    expect(r.failures).toEqual([]);
    expect(r.ran).toEqual(["page-seek"]);
    expect(r.na).toEqual([]);
  }, LIMIT_MS);

  it("page-seek: a live page whose clock is held for pending work longer than a frame wait is not a stalled stage", async () => {
    // ?slow: the load-time work takes 16 s, past FRAME_WAIT_MS (15 s). The live play holds the clock for it (as a seek does), so no frame
    // moves the clock meanwhile; the work is pending, so the stage is not stalled (a heavy section's floor build in a logged run).
    const r = await run(`${FAULTS}/page-seek.html?ok&own&slow`, ["page-seek"]);
    expect(r.failures).toEqual([]);
    expect(r.ran).toEqual(["page-seek"]);
  }, LIMIT_MS);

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
  }, LIMIT_MS);

  it("page-seek: a page that changes its text at half a beat passes, also when live play and a seek round that half apart", async () => {
    const r = await run(`${FAULTS}/page-seek.html?ok&rounding`, ["page-seek"]);
    expect(r.failures).toEqual([]);
  }, LIMIT_MS);

  it("page-seek --all: a frame that is the first after several moments is compared once", async () => {
    const r = await runGate({ root: ROOT, page: `${FAULTS}/page-seek.html?two&brief`, checks: ["page-seek"], all: true });
    const said = r.failures.map((l) => /DIV#\w+\. differs after seek\(\d+\)/.exec(l)?.[0]);
    expect(said).toHaveLength(new Set(said).size);
    // The first look, and at least one of the two moments of view b.
    expect(said.length).toBeGreaterThanOrEqual(4);
  }, LIMIT_MS);

  it("scrub-symmetry: a view below the first window is still scrubbed, and --views limits a per-view check to the views named", async () => {
    // View b sits at 2400 px, outside the 720 px window: the check scrolls to it.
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
  }, LIMIT_MS);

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
  }, LIMIT_MS);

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
  }, LIMIT_MS);

  latePages(["seek-twice", "scrub-symmetry"]);

  it("seek-twice: a fault in the second half of a hand-off that outlasts every beat is sought and fails", async () => {
    // The page's beats end at 1 s. The hand-off runs 2 s and draws a progress of its own each time from p = 0.6 on, so its last quarter point differs.
    const r = await run(`${FAULTS}/seek-twice.html?handoff=2`, ["seek-twice"]);
    expect(r.failures[0]).toMatch(/^seek-twice: seek\(1500\) in two fresh pages gave different pixels/);
    const ok = await run(`${FAULTS}/seek-twice.html?handoff=2&ok`, ["seek-twice"]);
    expect(ok.failures).toEqual([]);
  }, LIMIT_MS);

  for (const check of ["scrub-symmetry", "reduced-collapse"] as const) {
    it(`${check}: a fault in a view the page mounts only once scrolled to fails`, async () => {
      const r = await run(`${FAULTS}/${check}.html?scroll`, [check]);
      expect(named(r.failures)).toEqual([check]);
      expect(r.failures[0]).toMatch(EXPECT[check]);
    }, LIMIT_MS);
  }

  for (const q of ["tall", "heavy&below"]) {
    it(`scrub-symmetry: both of two views are scrubbed, and the one that does not go back fails (?${q})`, async () => {
      const ok = await run(`${FAULTS}/scrub-symmetry.html?ok&${q}`, ["scrub-symmetry"]);
      expect([ok.failures, ok.warnings, ok.untested, ok.na]).toEqual([[], [], [], []]);
      const bad = await run(`${FAULTS}/scrub-symmetry.html?${q}`, ["scrub-symmetry"]);
      expect(bad.failures).toEqual([expect.stringMatching(EXPECT["scrub-symmetry"])]);
    }, LIMIT_MS);
  }
});
