// What the gate's page tests share. They stand in six files, none much longer than the others, so that the parallel workers can share them: `gate.test.ts` (the run
// as a whole and its report), `gate-walk.test.ts` (the checks that watch the page live), `gate-seek.test.ts` (those that replay it),
// `gate-reduced.test.ts` (the one that opens it under reduced motion) `gate-views.test.ts` (those that read one view or hand-off) and `gate-focus.test.ts` (`lens-focus`, which reads one too). Each file runs the fault pages of its own checks.
// `gate-unmeasured.test.ts` and `gate-alone.test.ts` ask of the whole gate that it does not pass what it did not measure.
import path from "node:path";
import { expect, it } from "vitest";
import type { CheckName } from "../../src/checks/check.ts";
import { formatReport, runGate, type GateOptions, type GateReport } from "../../src/checks/gate.ts";
import type { InputEvent } from "../../src/stage/input-log.ts";

export const ROOT = path.resolve(import.meta.dirname, "../..");
export const FIX = "test/pages/fixtures";
export const FAULTS = `${FIX}/faults`;

/** No case may take longer, ms. */
export const LIMIT_MS = 140_000;

/** Runs the gate on `page`: every check, or only `checks`. */
export const run = (page: string, checks?: string[], more: Partial<GateOptions> = {}): Promise<GateReport> => runGate({ root: ROOT, page, ...(checks && { checks }), ...more });

/**
 * What `work` gives for each of `items`, in their order, two at a time: most of a gate run is waiting for frames. Not for a check that times them
 * (`first-frame-spike`).
 */
export async function pooled<T, R>(items: readonly T[], work: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  const left = [...items.entries()];
  await Promise.all([1, 2].map(async () => { for (let next = left.shift(); next; next = left.shift()) out[next[0]] = await work(next[1]); }));
  return out;
}

/** The one failure of a run whose checks found nothing to measure: it names them. */
export const nothing = (...checks: string[]): unknown[] => [expect.stringMatching(new RegExp(`^page: nothing was measured: ${checks.map((c) => `${c} \\(.*\\)`).join("; ")}$`))];

/** The one failure of a run in which no view was ever drawn. */
export const UNSEEN: unknown[] = [expect.stringMatching(/^page: no view was ever drawn \("/)];

/** The check each failure line names: the line's first word, without its colon. */
export const named = (failures: string[]): string[] => [...new Set(failures.map((l) => l.split(/[:\s]/)[0] as string))];

/** What each check says of its own fault page, `faults/<check>.html`. */
export const EXPECT = {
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
  "stock-drift": /^stock-drift: scene "b": grain = 0\.12, outside 0\.016 to 0\.035$/,
  "reduced-collapse": /^reduced-collapse: under reduced motion view "b" changed colour by [\d.]+\/255/,
  scheduler: /^scheduler: "a" updated while a hold names it/,
  "own-loop": /^own-loop: \/dist\/test\/pages\/fixtures\/faults\/base\.js called requestAnimationFrame/,
  "cue-source": /^cue-source: cue b\.slide has no src/,
  "lens-focus": /^lens-focus: view "b" is out of focus at the end of beat "only": its subject's blur is 0\.02000 of the frame's height/,
  rest: /^rest: the page came to rest at [\d.]+ s, and in the second after it the stage ran 0 frames and made \d+ draw calls?; at rest it must run none/,
} satisfies Partial<Record<CheckName, RegExp>>;

export type Faulted = keyof typeof EXPECT;

/** Which file runs which fault pages. `gate.test.ts` fails when a check of the gate is in none. */
export const FAULT_PAGES: Record<"gate" | "gate-walk" | "gate-seek" | "gate-reduced" | "gate-views" | "gate-focus", readonly Faulted[]> = {
  gate: ["first-frame-spike", "scheduler", "own-loop", "cue-source"],
  "gate-walk": ["no-screen-writes", "renderer-hygiene", "occluded", "swim", "stock-drift", "rest"],
  "gate-seek": ["seek-twice", "page-seek", "scrub-symmetry"],
  "gate-reduced": ["reduced-collapse"],
  "gate-views": ["endpoint-identity", "reverse-mirror", "hdr-headroom"],
  "gate-focus": ["lens-focus"],
};

/** The checks that would print `n/a`, or look at nothing, on a page that has no subject for them: their fault page with nothing planted must be judged. */
const JUDGED: readonly Faulted[] = ["endpoint-identity", "reverse-mirror", "page-seek", "scrub-symmetry", "hdr-headroom", "lens-focus", "first-frame-spike", "reduced-collapse", "rest"];

/**
 * One case per check of `file`. A fault page must fail its own check and no other, with that check's own failure text, and no check may crash. The same
 * page with nothing planted (`?ok`) passes its own check, and the check really ran: it printed no `n/a` line.
 */
export function faultPages(file: keyof typeof FAULT_PAGES): void {
  for (const check of FAULT_PAGES[file]) {
    it(`${check}: its fault page fails ${check} and no other check`, async () => {
      const r = await run(`${FAULTS}/${check}.html`);
      expect(r.failures.filter((l) => l.includes("could not run"))).toEqual([]);
      expect(r.ok).toBe(false);
      expect(named(r.failures)).toEqual([check]);
      expect(r.failures[0]).toMatch(EXPECT[check]);
      const lines = formatReport(r);
      expect(lines[0]).toBe(`failed: ${r.failures.length}`);
      expect(lines[1]?.startsWith(`${check}:`)).toBe(true);
    }, LIMIT_MS);
    if (!JUDGED.includes(check)) continue;
    it(`${check}: the same page with nothing planted passes ${check} and does not print n/a`, async () => {
      const r = await run(`${FAULTS}/${check}.html?ok`, [check]);
      expect(r.failures).toEqual([]);
      expect(r.ran).toEqual([check]);
      expect(r.na).toEqual([]);
    }, LIMIT_MS);
  }
}

/** The log scrolls the views into the window, opens them, and steps view b once its first beat has landed (scrub-symmetry needs a logged step). */
export const LATE_LOG = [
  { t: 0.2, kind: "scroll", y: 400 },
  { t: 0.5, kind: "value", name: "open", value: "on" },
  { t: 1.6, kind: "step", owner: "b" },
] as InputEvent[];

/**
 * `?late`: the fault page makes its views only when a logged input sets the stage value "open" (as the floors of a heavy scroll-driven section open).
 * Each check that tests a named view must play the log first and find the planted fault in that view: not n/a, and no "views:" line.
 */
export function latePages(checks: readonly Faulted[]): void {
  for (const check of checks) {
    it(`--log: ${check} tests a view a logged input opens, and finds its fault there`, async () => {
      const r = await run(`${FAULTS}/${check}.html?late`, [check], { views: [check === "swim" ? "a" : "b"], log: LATE_LOG });
      expect(r.failures.filter((l) => l.startsWith("views:"))).toEqual([]);
      expect(r.na).toEqual([]);
      expect(named(r.failures)).toEqual([check]);
      expect(r.failures[0]).toMatch(EXPECT[check]);
    }, LIMIT_MS);
  }
}
