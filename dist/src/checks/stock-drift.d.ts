import type { Check } from "./check.js";
/**
 * Fails when a view's grade has a value outside the stock's bands. The bands are a gate, judged on bar 02
 * (`finish/stock.ts`). A `plain` or `bypass` view applies no grade and is skipped; the gate's kit line names the `plain` views. The grade a
 * scene sets with `s.grade` is read at every scroll stop, each view once the stage has drawn it.
 */
export declare const check: Check;
