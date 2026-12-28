// The bar's gate, in four files: this one, `gate-clock.test.ts`, `gate-handoff.test.ts` and `gate-views.test.ts`. `test/pages/bar-gate.ts` says which
// checks each runs, and why they are grouped so. Run one alone with `pnpm test:page bars/02-letter/gate-clock.test.ts`.
import { describe } from "vitest";
import { everyCheckHasAGroup, gateGroups } from "../../test/pages/bar-gate.ts";

describe("bar 02, letter under a door: the page as it is scrolled", () => {
  everyCheckHasAGroup("02-letter");
  gateGroups("02-letter", "gate", []);
});
