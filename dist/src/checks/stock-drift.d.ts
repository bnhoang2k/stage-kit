import type { Check } from "./check.js";
/**
 * Fails when a view's grade has a value outside the stock's bands, or one that is no finite number. The bands are a gate, judged on bar 02
 * (`finish/stock.ts`). A `plain` or `bypass` view applies no grade and is skipped; the gate's kit line names the `plain` views. The grade a
 * scene sets with `s.grade` is read at every scroll stop. `tested`: the film views whose scene ran (`exercised`): a held view still has the default
 * grade, which says nothing about the one its scene will set.
 */
export declare const check: Check;
