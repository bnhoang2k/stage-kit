// The bar's gate, one of four files: see `gate.test.ts`.
import { describe } from "vitest";
import { gateGroups } from "../../test/pages/bar-gate.ts";

describe("bar 02, letter under a door: the hand-off, and the page's own content", () => {
  // The page has one still heading, so nothing of it follows the clock.
  gateGroups("02-letter", "gate-handoff", ["page-seek"]);
});
