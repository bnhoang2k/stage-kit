// The gate as a whole: its report, its options and its command, and the checks whose tests are few. The others have their own files (`gate-run.ts` lists
// them).
import { execFile } from "node:child_process";
import path from "node:path";
import { promisify } from "node:util";
import { afterAll, describe, expect, it } from "vitest";
import { openPage, closeBrowser } from "../../src/checks/harness.ts";
import { serve } from "../../src/checks/serve.ts";
import { CHECKS, GateUsageError, formatReport, runGate } from "../../src/checks/gate.ts";
import { EXPECT, FAULTS, FAULT_PAGES, FIX, LIMIT_MS, ROOT, UNSEEN, faultPages, named, run } from "./gate-run.ts";

const WIRED = CHECKS.map((c) => c.name);

afterAll(closeBrowser);

describe("the gate", () => {
  faultPages("gate");

  it("the two-view fixture passes every check", async () => {
    const r = await run(`${FIX}/two-views.html?rests`);
    expect(r.failures).toEqual([]);
    expect(r.ok).toBe(true);
    expect(r.ran).toEqual(WIRED);
    const lines = formatReport(r);
    expect(lines[0]).toMatch(/^passed \(\d+\.\d s, 18 checks, \d+ n\/a\)$/);
    expect(lines.filter((l) => l.startsWith("kit:"))).toHaveLength(1);
    expect(lines.find((l) => l.startsWith("kit:"))).toContain("views a, b");
    // The fixture's views use the plain finish, so the band check skips them and the kit line names them.
    expect(r.warnings).toEqual([]);
    expect(lines.find((l) => l.startsWith("kit:"))).toContain("plain finish, no grade and so no stock bands: a, b");
    // The fixture has no hand-off, no declared light and no view that enters later, so those checks say so in plain words: n/a, not skipped.
    expect(r.na).toEqual(
      expect.arrayContaining([
        "n/a: endpoint-identity: no hand-off exists at load or on the walk",
        "n/a: reverse-mirror: no hand-off exists at load or on the walk",
        "n/a: hdr-headroom: no scene declares a light (SceneDef.lights)",
      ]),
    );
    expect(formatReport(r).some((l) => l.startsWith("skipped"))).toBe(false);
  }, LIMIT_MS);

  it("a clean fault-folder page passes with no warning", async () => {
    const r = await run(`${FAULTS}/clean.html`);
    expect(r.failures).toEqual([]);
    expect(r.warnings).toEqual([]);
  }, LIMIT_MS);

  it("every check the gate runs has its fault page in one of the gate files", () => {
    expect(Object.values(FAULT_PAGES).flat().sort()).toEqual([...WIRED].sort());
  });

  it("each run opens only the pages its checks need", async () => {
    /** The pages a run opens: how often the page's file is asked for. */
    const loads = async (page: string, checks?: string[]): Promise<number> => {
      let n = 0;
      const r = await run(page, checks, { headers: (at) => ((n += at === `/${page.split("?")[0]}` ? 1 : 0), {}) });
      expect(r.failures).toEqual([]);
      return n;
    };
    // The checks that watch the walk, and what a page lists, all come from the first page. The two hand-off checks share one page for each hand-off,
    // `hdr-headroom` and `lens-focus` one for each view that has a light or a lens. A check that only seeks lists nothing on the walk.
    expect(await loads(`${FAULTS}/clean.html`, ["no-screen-writes", "renderer-hygiene", "occluded", "stock-drift", "scheduler", "own-loop", "cue-source"])).toBe(1);
    expect(await loads(`${FAULTS}/endpoint-identity.html?ok`, ["endpoint-identity", "reverse-mirror"])).toBe(2);
    expect(await loads(`${FAULTS}/hdr-headroom.html?ok&pair`, ["hdr-headroom", "lens-focus"])).toBe(3);
    // Two views with one still beat each and no light, lens or hand-off: the walk, `swim`, two of `seek-twice` (one moment), the live page of `page-seek`,
    // one that looks for a lens, one of `first-frame-spike`, two of `reduced-collapse` and one of `rest`.
    expect(await loads(`${FIX}/two-views.html?rests`)).toBe(10);
  }, LIMIT_MS);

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
  }, LIMIT_MS);

  it("--views: a per-view check's n/a tests no view, so hdr-headroom's n/a fails a named view the same way scrub-symmetry's does", async () => {
    // The two-view fixture declares no light and has one beat per view: both checks answer n/a. AGENTS.md lists both as per-view checks, and a
    // named view that no asked per-view check tested fails the run, whichever of them answered n/a.
    for (const check of ["hdr-headroom", "scrub-symmetry"]) {
      const r = await runGate({ root: ROOT, page: `${FIX}/two-views.html`, checks: [check], views: ["a"] });
      expect(r.na).toHaveLength(1);
      expect(r.na[0]).toMatch(new RegExp(`^n/a: ${check}: `));
      expect(r.failures).toEqual([`views: --views names "a", but no asked check tested it (${check} each reported n/a or never listed it); pass --log with a recorded input log that reaches and opens it`]);
    }
  }, LIMIT_MS);

  it("--views: a view name the page never makes fails the run instead of passing with nothing tested", async () => {
    const r = await runGate({ root: ROOT, page: `${FIX}/two-views.html`, checks: ["stock-drift"], views: ["a", "nope"] });
    expect(r.ok).toBe(false);
    expect(r.failures).toEqual(['views: --views names "nope", but no view "nope" appeared on a walk from top to bottom, so the per-view checks tested nothing for it']);
  }, LIMIT_MS);

  it("--views: stock-drift looks only at the views named; hdr-headroom warns about a light in a beat that is never played", async () => {
    const clean = await runGate({ root: ROOT, page: `${FAULTS}/stock-drift.html`, checks: ["stock-drift"], views: ["a"] });
    expect(clean.failures).toEqual([]);
    expect(clean.warnings).toEqual([]);
    const bad = await runGate({ root: ROOT, page: `${FAULTS}/stock-drift.html`, checks: ["stock-drift"], views: ["b"] });
    expect(bad.failures).toHaveLength(1);
    expect(bad.failures[0]).toMatch(EXPECT["stock-drift"]);
    expect(bad.warnings).toEqual([]);
    const ghost = await runGate({ root: ROOT, page: `${FAULTS}/hdr-headroom.html?ok&ghost`, checks: ["hdr-headroom"] });
    expect(ghost.failures).toEqual([]);
    expect(ghost.warnings).toEqual(['warning: hdr-headroom: view "b" light (0.8, 0.8) is lit in beat(s) "nope", which the sheet never plays by itself, so it was not read']);
  }, LIMIT_MS);

  it("a view a check never looked at is named: stock-drift on a page whose two views stay held prints both untested, on the first line too", async () => {
    const r = await run(`${FAULTS}/stock-drift.html?held`, ["stock-drift"]);
    expect(r.failures).toEqual(UNSEEN);
    expect(r.untested).toEqual(['untested: stock-drift: view "a"', 'untested: stock-drift: view "b"']);
    const lines = formatReport(r);
    expect(lines[0]).toBe("failed: 1");
    // seek-twice compares every view in the window, and view b of this page is below it.
    expect(formatReport(await run(`${FIX}/unmeasured.html`, ["seek-twice"]))[0]).toMatch(/^passed \(\d+\.\d s, 1 checks, 1 untested\)$/);
    expect(lines).toContain('untested: stock-drift: view "b"');
  }, LIMIT_MS);

  it("a page on which nothing of the stage ever shows fails instead of passing with nothing looked at", async () => {
    const r = await run(`${FAULTS}/empty.html`, ["renderer-hygiene"]);
    expect(named(r.failures)).toEqual(["page"]);
    expect(r.ok).toBe(false);
  }, LIMIT_MS);

  it("scheduler: more heavy scenes updating than maxHeavy fails scheduler and nothing else", async () => {
    const r = await run(`${FAULTS}/scheduler-max-heavy.html`);
    expect(r.failures.filter((l) => l.includes("could not run"))).toEqual([]);
    expect(named(r.failures)).toEqual(["scheduler"]);
    expect(r.failures[0]).toMatch(/^scheduler: 2 heavy participants updated in one frame \(a, b\); maxHeavy is 1/);
  }, LIMIT_MS);

  it("first-frame-spike: a heavy synchronous loop on the first update fails by the time line only (no program line)", async () => {
    const r = await run(`${FAULTS}/first-frame-spike.html?slow`);
    expect(r.failures.filter((l) => l.includes("could not run"))).toEqual([]);
    expect(named(r.failures)).toEqual(["first-frame-spike"]);
    expect(r.failures).toHaveLength(1);
    expect(r.failures[0]).toMatch(/^first-frame-spike: the first frame after view "b" entered took [\d.]+ ms, not under 3 times the steady frame the stage drew after it/);
  }, LIMIT_MS);

  it("first-frame-spike: the quiet spot sits below the drawn band, so the planted slow first update still fails with a margin over half a window", async () => {
    // margin 600 is a test value only: over half of any gate window up to 1199 px tall, and under the PARK_SCREENS bound.
    const r = await runGate({ root: ROOT, page: `${FAULTS}/first-frame-spike.html?slow&margin=600`, checks: ["first-frame-spike"] });
    // The slow first update must land when the view enters, not at the quiet spot: a quiet spot inside the band would hide the spike.
    // Warm-up measures "near" from the drawn band, so the quiet spot (half a window below the band) warms the view: no program-build line, only
    // the planted slow update's time line.
    expect(r.failures).toEqual([expect.stringMatching(/^first-frame-spike: the first frame after view "b" entered took [\d.]+ ms, not under 3 times the steady frame the stage drew after it/)]);
  }, LIMIT_MS);

  it("first-frame-spike: a hand-off run made at load on a late view passes with `arriving` and fails by a program count without it", async () => {
    // The page has a run owning view b at load and a material used only in b. Warm-up must compile it while the view is owned.
    const ok = await run(`${FAULTS}/handoff-at-load.html`, ["first-frame-spike"]);
    expect(ok.failures).toEqual([]);
    expect(ok.na.filter((l) => l.startsWith("n/a: first-frame-spike"))).toEqual([]);
    const bad = await run(`${FAULTS}/handoff-at-load.html?noarriving`, ["first-frame-spike"]);
    expect(bad.failures.filter((l) => l.includes("could not run"))).toEqual([]);
    expect(bad.failures[0]).toMatch(/^first-frame-spike: \d+ new programs? (was|were) built as view "b" came in/);
  }, LIMIT_MS);

  it("a stage that stops drawing is a named failure after the bound, not a hang", async () => {
    const r = await run(`${FAULTS}/stalls.html`, ["swim"]);
    expect(r.failures).toEqual(["swim: the stage drew no frame for 15 s"]);
  }, LIMIT_MS);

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

  it("an empty run is a usage error: --checks with no names, or only checks that need a page when none is given", async () => {
    await expect(run(`${FAULTS}/clean.html`, [])).rejects.toBeInstanceOf(GateUsageError);
    await expect(runGate({ root: ROOT, source: `${FAULTS}/source-ok`, checks: ["stock-drift"] })).rejects.toBeInstanceOf(GateUsageError);
  });

  it("a malformed stage-exempt.json is a usage error that names the file", async () => {
    await expect(run(`${FAULTS}/bad-exempt/index.html`)).rejects.toThrow(/stage-exempt\.json is not valid JSON/);
    await expect(run(`${FAULTS}/bad-exempt/index.html`)).rejects.toBeInstanceOf(GateUsageError);
  });

  it("own-loop names the caller's file, and the same page passes when its timer file is on stage-exempt.json (the gate prints the exemption)", async () => {
    const bare = await run(`${FAULTS}/tween-unlisted.html`, ["own-loop"]);
    expect(bare.failures).toHaveLength(1);
    expect(bare.failures[0]).toContain("/faults/exempt/tween.js called setTimeout");
    const listed = await run(`${FAULTS}/exempt/index.html`, ["own-loop"]);
    expect(listed.failures).toEqual([]);
    expect(listed.exempt).toEqual(["exempt: exempt/tween.js: a DOM-only caption tween that touches no scene"]);
    expect(formatReport(listed)).toContain("exempt: exempt/tween.js: a DOM-only caption tween that touches no scene");
  }, LIMIT_MS);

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
      await server.close();
    }
  }, 60_000);

  it("--checks runs only the checks named, and a name that is no check is a usage error", async () => {
    const r = await run(`${FAULTS}/clean.html`, ["cue-source"]);
    expect([r.ran, r.na, r.untested]).toEqual([["cue-source"], [], []]);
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
