// The bar's gate, one of four files: see `gate.test.ts`.
import { describe } from "vitest";
import { gateGroups } from "../../test/pages/bar-gate.ts";

describe("bar 02, letter under a door: the page clock", () => {
  // The take comes to rest on its last frame, so `rest` judges it.
  gateGroups("02-letter", "gate-clock", []);
});
