// Each check by itself on a page where it cannot measure: `--checks <name>` must not pass there. A check added later is in these cases by itself.
import { afterAll, describe, expect, it } from "vitest";
import { CHECKS, OPT_IN_CHECKS, type GateOptions } from "../../src/checks/gate.ts";
import { closeBrowser } from "../../src/checks/harness.ts";
import type { InputEvent } from "../../src/stage/input-log.ts";
import { FIX, LIMIT_MS, pooled, run } from "./gate-run.ts";

afterAll(closeBrowser);

const PAGE = `${FIX}/unmeasured.html`;
/** Every check, but of those that watch the walk only one: the gate looks at the pictures of the walk itself, whichever of them asks for it. */
const WATCHERS = CHECKS.filter((c) => "watch" in c).map((c) => c.name);
const NAMES = [...CHECKS, ...OPT_IN_CHECKS].map((c) => c.name).filter((n) => !WATCHERS.slice(1).includes(n));

/** The checks that pass when each runs alone on `query`. */
async function passing(query: string, names: readonly string[] = NAMES, more: Partial<GateOptions> = {}): Promise<string[]> {
  const out = await pooled(names, async (name) => ((await run(`${PAGE}?${query}`, [name], more)).ok ? [name] : []));
  return out.flat();
}

describe("a check that runs alone", () => {
  it("does not pass on a page whose views are held shut the whole time", async () => expect(await passing("handoff&lens&plant=held")).toEqual([]), 2 * LIMIT_MS);

  it("does not pass on a page that draws a value that is no number", async () => expect(await passing("handoff=nan&lens&plant=nan-pixels")).toEqual([]), 2 * LIMIT_MS);

  it("does not pass with a log on either of them", async () => {
    // A log is played by the checks that list the views, so the gate walks the page for them itself.
    const log: InputEvent[] = [{ t: 0.1, kind: "scroll", y: 300 }];
    // The page shuts its views as it loads, and a log recorded there holds that.
    const shut: InputEvent[] = [{ t: 0, kind: "flag", name: "closed", v: true }, ...log];
    const some = ["swim", "rest", "endpoint-identity", "lens-focus", "reduced-collapse", "stock-drift"];
    expect([await passing("handoff&lens&plant=held", some, { log: shut }), await passing("handoff&plant=nan-pixels", some, { log, views: ["b"] })]).toEqual([[], []]);
  }, 2 * LIMIT_MS);

  it("does not pass on a page that shows nothing", async () => expect(await passing("plant=empty", ["seek-twice", "own-loop", "rest"], { views: ["b"] })).toEqual([]), LIMIT_MS);

  it("does not pass a view that shows nothing in any beat of a longer sheet, also with a log that only scrolls", async () => {
    const log: InputEvent[] = [{ t: 0.1, kind: "scroll", y: 700 }];
    expect([await passing("beats&plant=empty", ["own-loop", "rest", "swim"]), await passing("beats&plant=empty", ["own-loop", "reduced-collapse"], { log })]).toEqual([[], []]);
  }, LIMIT_MS);

  it("passes one that shows something only between two looks, also when a log goes on after it", async () => {
    const log: InputEvent[] = [{ t: 0.1, kind: "scroll", y: 700 }, { t: 5, kind: "value", name: "later", value: "on" }];
    expect([await passing("beats&plant=flies-through", ["own-loop"]), await passing("beats&plant=flies-through", ["own-loop"], { log })]).toEqual([["own-loop"], ["own-loop"]]);
  }, LIMIT_MS);

  it("does not pass on a page with nothing for it: no hand-off, no lens, no declared light, no log, no film", async () => {
    const none = ["endpoint-identity", "reverse-mirror", "page-seek", "scrub-symmetry", "hdr-headroom", "lens-focus", "film-seam", "film-freeze", "film-handback", "film-stale", "lens-speed"];
    expect(await passing("", none)).toEqual([]);
  }, LIMIT_MS);

  // Without this the cases above could hold because every run fails. first-frame-spike times frames, which pages side by side spoil: gate.test.ts has its honest page.
  it("passes on the honest page when it has something to measure there", async () => {
    const some = ["no-screen-writes", "renderer-hygiene", "occluded", "swim", "endpoint-identity", "reverse-mirror", "seek-twice", "lens-focus", "stock-drift", "reduced-collapse", "scheduler", "own-loop", "cue-source"];
    expect(await passing("handoff&lens", some)).toEqual(some);
  }, 2 * LIMIT_MS);
});
