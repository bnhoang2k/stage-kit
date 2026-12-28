// The gate must not say "passed" for a part of the page that is missing, for a value that is no number, or when it measured nothing. An honest page is
// run in each way a beat can be driven, then with one fault planted at a time, and then with what looks like a fault and is none
// (`fixtures/unmeasured.ts`). gate-alone.test.ts asks the same of each check by itself.
import { spawnSync } from "node:child_process";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { closeBrowser } from "../../src/checks/harness.ts";
import type { InputEvent } from "../../src/stage/input-log.ts";
import { FIX, LIMIT_MS, ROOT, pooled, run } from "./gate-run.ts";

afterAll(closeBrowser);

const PAGE = `${FIX}/unmeasured.html`;
/** Checks that between them walk the page, replay it, and open it under reduced motion. None times a frame, so pages side by side do not trouble them. */
const LOOKS = ["renderer-hygiene", "seek-twice", "lens-focus", "stock-drift", "reduced-collapse"];

/** Enough for a fault of the page itself, which any check finds: this one makes the walk and no more. */
const WALK = ["stock-drift"];
const OF_PAGE = /=(?:create|update|render|page|binding)-|-missing$|=shader-broken|=nan-(?:grade|light-grade)|=held|=(?:host|sends|rejects|says|fetch|caught)-|=cancelled|=observer/;
const checksFor = (query: string): string[] => (OF_PAGE.test(query) ? WALK : LOOKS);

const NO_NUMBER = /^page: view "b" drew \d+ of 10800 pixels with a value that is no finite number, the first at \(\d+, \d+\), /;
const NOTHING_SHOWN = 'page: view "b" showed nothing: its picture was empty each time the gate looked; one that an input brings in needs --log';
const missing = (file: string): string => `page: the page asks for /test/pages/fixtures/${file}, which did not load (404)`;
const broke = (what: string): string => `page: the page logged stage-kit: scene "b" failed: planted: ${what}`;

/** The line each planted fault must fail with. */
const FAULTS: Record<string, string | RegExp> = {
  "plant=create-throws": broke("no model"),
  "plant=update-throws": broke("no such bone"),
  "plant=render-throws": broke("no such pass"),
  "plant=reduced-throws": `${broke("no still picture")} (under reduced motion only)`,
  "plant=page-throws": "page: the page threw an error that nothing caught: planted: a late error",
  "plant=page-rejects": "page: the page threw an error that nothing caught: planted: a load that failed",
  "plant=reduced-page-throws": "page: the page threw an error that nothing caught: planted: a late error (under reduced motion only)",
  "plant=binding-throws": 'page: the page logged stage-kit: binding of cue "slide" on "b" failed and was removed: planted: no caption',
  "plant=image-missing": missing("no-such-picture.png"),
  "plant=script-missing": missing("no-such-script.js"),
  "plant=texture-missing": missing("no-such-texture.png"),
  "plant=model-missing": missing("no-such-model.glb"),
  "plant=shader-broken": /^page: the page logged THREE\.WebGLProgram: Shader Error/,
  "plant=nan-pixels": NO_NUMBER,
  "plant=endless-pixels": NO_NUMBER,
  "plant=nan-midway": NO_NUMBER,
  "plant=nan-at-the-end": NO_NUMBER,
  "plant=nan-grade": 'stock-drift: scene "b": exposure = NaN, which is no finite number',
  "plant=nan-light-grade": 'stock-drift: scene "b": light.saturation = NaN, which is no finite number',
  "plant=empty": NOTHING_SHOWN,
  "plant=nan-place": NOTHING_SHOWN,
  "plant=held": /^page: no view was ever drawn \("a", "b"\)/,
  "handoff=throws": 'page: the page logged stage-kit: hand-off "crossfade" failed in view "a": planted: the hand-off breaks',
  "handoff=nan": /^page: view "a" drew \d+ of 10800 pixels with a value that is no finite number/,
  "lens&plant=nan-place": /^lens-focus: view "b" has no focus at the end of beat "only": its subject's blur is NaN/,
};

/** Those that hang on where the beat stands, so on what drives it. */
const BY_BEAT = ["plant=update-throws", "plant=nan-midway", "plant=nan-at-the-end"];

const HONEST = ["", "lens", "handoff", "plant=fades-out", "plant=fades-in", "plant=flies-through", "plant=host-script", "plant=sends-beacon", "plant=bright-light", "plant=rejects-abort", "plant=cancelled-animation", "plant=observer-loop", "plant=says-warning", "plant=says-error", "plant=fetch-handled", "plant=caught-error"];

/** The input that plays the steps of `?drive=step`: the walk plays no other than a scroll. */
const more = (drive: string) => (drive === "step" ? { log: ["b", "a"].map((owner): InputEvent => ({ t: 0.3, kind: "step", owner })) } : {});

/** The pages of `queries` whose run does not hold `line(query)` as a failure, each with what the gate said. None: every fault was found. */
async function missed(drive: string, queries: readonly string[]): Promise<string[]> {
  const out = await pooled(queries, async (q) => {
    const r = await run(`${PAGE}?drive=${drive}&${q}`, checksFor(q), more(drive));
    const want = FAULTS[q] as string | RegExp;
    return !r.ok && r.failures.some((l) => (typeof want === "string" ? l === want : want.test(l))) ? [] : [`${drive}, ${q}: ${r.failures.join(" | ") || "passed"}`];
  });
  return out.flat();
}

describe("the gate does not pass what it did not measure", () => {
  it.each(["time", "step", "scroll", "input"])("an honest page driven by %s passes", async (drive) => {
    const r = await run(`${PAGE}?drive=${drive}`, LOOKS, more(drive));
    expect([r.failures, r.warnings]).toEqual([[], []]);
  }, LIMIT_MS);

  // In parts, each well under what one test may take.
  it.each([0, 1, 2])("each planted fault fails with its own line, part %i", async (part) => {
    expect(await missed("time", Object.keys(FAULTS).filter((_, k) => k % 3 === part))).toEqual([]);
  }, 2 * LIMIT_MS);

  it.each(["step", "scroll"])("so does one that hangs on the beat, on a page driven by %s", async (drive) => expect(await missed(drive, BY_BEAT)).toEqual([]), LIMIT_MS);

  it("a view that shows nothing fails on a page driven by scroll or by input, and when a log plays its steps", async () => {
    expect(await missed("scroll", ["plant=empty"])).toEqual([]);
    expect(await missed("input", ["plant=empty"])).toEqual([]);
    expect(await missed("step", ["plant=empty"])).toEqual([]);
    // With no log its step never comes, and nobody saw it with its beat at its end.
    const waits = await run(`${PAGE}?drive=input&plant=empty`, ["renderer-hygiene"]);
    expect(waits.untested).toEqual(['untested: page: view "b": its picture was empty each time the gate looked, and it was not looked at with its beats at their end']);
  }, LIMIT_MS);

  it.each([0, 1])("what only looks like a fault passes, part %i", async (part) => {
    const said = await pooled(HONEST.filter((_, k) => k % 2 === part), async (q) => {
      const r = await run(`${PAGE}?${q}`, checksFor(q));
      return r.failures.map((l) => `${q}: ${l}`);
    });
    expect(said.flat()).toEqual([]);
  }, 2 * LIMIT_MS);

  it("an error the page logs itself, and a file it fetches and does without, are warnings", async () => {
    const [says, fetches] = await pooled(["plant=says-error", "plant=fetch-handled"], (q) => run(`${PAGE}?${q}`, ["stock-drift"]));
    expect(says?.warnings).toEqual(["page: the page logged an error: the page's own word"].map((l) => expect.stringContaining(l)));
    expect(fetches?.warnings).toEqual(["page: the page asks for /test/pages/fixtures/no-such-sidecar.json, which did not load (404)"].map((l) => expect.stringContaining(l)));
  }, LIMIT_MS);

  it("reverse-mirror: a hand-off that draws one picture all along is untested, and the run fails when nothing else was measured", async () => {
    const r = await run(`${PAGE}?handoff=same`, ["reverse-mirror"]);
    expect(r.failures).toEqual(["page: nothing was measured: reverse-mirror (it tested no hand-off)"]);
    expect(r.untested).toEqual(['untested: reverse-mirror: hand-off "crossfade"']);
  }, LIMIT_MS);

  it("a page that stops answering fails, and the gate ends", async () => {
    const r = await run(`${PAGE}?deaf`, ["stock-drift"], { checkLimitMs: 5_000 });
    expect(r.failures).toEqual([expect.stringMatching(/^page: did not finish in 35 s \(the gate's bound for opening the page\); the gate stopped here\. Open pages then: a page that did not answer in 5 s$/)]);
  }, LIMIT_MS);
});

describe("the command does not pass a run that names nothing", () => {
  const gate = (...args: string[]) => {
    const r = spawnSync(process.execPath, [path.join(ROOT, "dist/src/cli/stage-kit.js"), "gate", ...args], { cwd: ROOT, encoding: "utf8" });
    return [r.status, r.stderr + r.stdout];
  };

  it.each([
    [["--views", "", PAGE], "--views needs at least one view name"],
    [["--checks", "", PAGE], "--checks needs at least one check name"],
    [["--source", ""], '--source "" is not a folder'],
    [["--source", "no-such-folder"], '--source "no-such-folder" is not a folder'],
    [[PAGE, `${FIX}/two-views.html`], `one page a run: ${PAGE} was given, and then ${FIX}/two-views.html`],
    [["--chekcs", "swim", PAGE], "--chekcs is no option"],
  ])("%j ends with 2 and says why", (args, why) => {
    const [status, said] = gate(...args);
    expect(said).toContain(why);
    expect(status).toBe(2);
  });

  it("a source folder with no file to scan fails", () => {
    const [status, said] = gate("--source", "bars/02-letter/film");
    expect(said).toMatch(/own-loop: the --source folder holds no .* file/);
    expect(status).toBe(1);
  });
});
