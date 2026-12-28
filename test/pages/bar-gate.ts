// A bar's gate: the whole gate passes on its page, with no exemption and no stock-drift warning. One run of all the checks is long on a bar's scenes in
// software drawing, so they run in groups, one `it` each, in several files that the parallel workers share. The checks of a group share pages: the seven
// that watch the walk, the two that read a hand-off, and those that read one view. A check this bar has nothing for goes with others: a run that measured
// nothing fails.
import { existsSync } from "node:fs";
import path from "node:path";
import { afterAll, expect, it } from "vitest";
import type { CheckName } from "../../src/checks/check.ts";
import { CHECKS, runGate } from "../../src/checks/gate.ts";
import { closeBrowser } from "../../src/checks/harness.ts";
import { ROOT } from "./gate-run.ts";

/** How long one group may take: a guard against a hang. The slowest took 296 s with all four files at once on 4 cores and no graphics card. */
const GROUP_LIMIT_MS = 500_000;

/** The groups by the test file that runs them, `bars/<bar>/<file>.test.ts`, each in the gate's own order. The files take about equal time. */
const GROUPS = {
  gate: [["no-screen-writes", "renderer-hygiene", "occluded", "stock-drift", "scheduler", "own-loop", "cue-source"], ["swim"]],
  "gate-clock": [["seek-twice"], ["reduced-collapse"], ["rest"]],
  "gate-handoff": [["endpoint-identity", "reverse-mirror", "page-seek"]],
  "gate-views": [["scrub-symmetry", "hdr-headroom", "lens-focus", "first-frame-spike"]],
} as const satisfies Record<string, readonly (readonly CheckName[])[]>;

/** The case that no check of the gate is in no group, and no group in no file of `bar`. */
export function everyCheckHasAGroup(bar: string): void {
  it("every check the gate runs is in a group, and every group in a file", () => {
    expect(Object.values(GROUPS).flat(2).sort()).toEqual(CHECKS.map((c) => c.name).sort());
    expect(Object.keys(GROUPS).filter((file) => !existsSync(path.join(ROOT, "bars", bar, `${file}.test.ts`)))).toEqual([]);
  });
}

/** One case for each group of `file`. `none`: the checks this bar has nothing for. They must print `n/a`, and no other may. */
export function gateGroups(bar: string, file: keyof typeof GROUPS, none: readonly CheckName[]): void {
  afterAll(closeBrowser);
  for (const checks of GROUPS[file]) {
    it(`${checks.join(", ")}: no failure, no warning and no exemption`, async () => {
      const r = await runGate({ root: ROOT, page: `bars/${bar}/index.html`, checks: [...checks] });
      expect(r.failures).toEqual([]);
      expect(r.warnings).toEqual([]);
      expect(r.exempt).toEqual([]);
      expect(r.ran).toEqual(checks);
      expect(r.ok).toBe(true);
      expect(r.na.map((l) => l.split(": ")[1])).toEqual(checks.filter((c) => none.includes(c)));
    }, GROUP_LIMIT_MS);
  }
}
