// The bar's gate: the whole gate passes on the page, with no exemption and no stock-drift warning. The gate has 17 page checks, and one run of all of
// them is over 140 s, so the test runs them in ten groups (one `it` each). Run a group alone with `-t "group 1"`.
// The group names, in the order of the gate's own table: a case fails if the gate gains a check this file does not place in a group.
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CHECKS, runGate } from "../../src/checks/gate.ts";

const ROOT = path.resolve(import.meta.dirname, "../..");
const PAGE = "bars/02-letter/index.html";
/** How long one group may take. The slowest took 202 s on a Mac in light use, drawn without a graphics card. */
const GROUP_LIMIT_MS = 300_000;

const GROUPS: Record<string, string[]> = {
  "group 1": ["no-screen-writes", "renderer-hygiene", "occluded"],
  "group 2": ["swim"],
  "group 3": ["endpoint-identity"],
  "group 4": ["reverse-mirror"],
  "group 5": ["seek-twice"],
  "group 6": ["page-seek"],
  "group 7": ["scrub-symmetry", "hdr-headroom"],
  "group 8": ["first-frame-spike", "stock-drift"],
  "group 9": ["reduced-collapse", "scheduler"],
  "group 10": ["own-loop", "cue-source", "rest"],
};

describe("bar 02, letter under a door", () => {
  it("every check the gate runs is in a group", () => {
    expect(Object.values(GROUPS).flat().sort()).toEqual(CHECKS.map((c) => c.name).sort());
  });

  for (const [name, checks] of Object.entries(GROUPS)) {
    it(`${name} (${checks.join(", ")}) passes with no warning and no exemption`, async () => {
      const r = await runGate({ root: ROOT, page: PAGE, checks });
      expect(r.failures).toEqual([]);
      expect(r.warnings).toEqual([]);
      expect(r.exempt).toEqual([]);
      expect(r.ran).toEqual(checks);
      expect(r.ok).toBe(true);
      // The bar has a hand-off and a declared light, so those checks really ran: none may print n/a.
      expect(r.na.filter((l) => /endpoint-identity|reverse-mirror|hdr-headroom/.test(l))).toEqual([]);
    }, GROUP_LIMIT_MS);
  }
});
