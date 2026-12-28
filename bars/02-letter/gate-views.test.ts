// The bar's gate, one of four files: see `gate.test.ts`.
import { describe } from "vitest";
import { gateGroups } from "../../test/pages/bar-gate.ts";

describe("bar 02, letter under a door: the view", () => {
  // The bar's one view has one beat and is in the first window. It has a declared light and a lens.
  gateGroups("02-letter", "gate-views", ["scrub-symmetry", "first-frame-spike"]);
});
