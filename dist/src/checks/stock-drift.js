import { exercised } from "./check.js";
import { STOCK, checkStock } from "../finish/stock.js";
/** The bands say this of their own two values. */
const BANDED = Object.keys(STOCK);
/** Each value of a grade that is no finite number, but for the words (`tone`): the finishing pass turns the whole picture black with one, or drops it. */
function noNumbers(grade, at = "") {
    return Object.entries(grade).flatMap(([k, v]) => {
        const key = at + k;
        if (typeof v === "string" || Number.isFinite(v) || BANDED.includes(key))
            return [];
        return typeof v === "object" && v !== null ? noNumbers(v, `${key}.`) : [`${key} = ${String(v)}, which is no finite number`];
    });
}
/**
 * Fails when a view's grade has a value outside the stock's bands, or one that is no finite number. The bands are a gate, judged on bar 02
 * (`finish/stock.ts`). A `plain` or `bypass` view applies no grade and is skipped; the gate's kit line names the `plain` views. The grade a
 * scene sets with `s.grade` is read at every scroll stop. `tested`: the film views whose scene ran (`exercised`): a held view still has the default
 * grade, which says nothing about the one its scene will set.
 */
export const check = {
    name: "stock-drift",
    subject: "view",
    watch(ctx) {
        const seen = new Map();
        const tested = new Set();
        return {
            visit({ state }) {
                for (const v of state.views) {
                    if (!ctx.wants(v.id))
                        continue;
                    if (v.finish !== "film") {
                        tested.add(v.id); // read, and it declares that it has no grade to hold to the bands
                        continue;
                    }
                    if (exercised(state, v.id))
                        tested.add(v.id);
                    // The first drift stays: a grade that is right again further down the page was wrong all the same.
                    const drift = [...checkStock(v.grade), ...noNumbers(v.grade)];
                    if (drift.length > 0 && !seen.has(v.id))
                        seen.set(v.id, drift);
                }
            },
            found: () => ({ failures: [...seen].flatMap(([id, lines]) => lines.map((l) => `stock-drift: scene "${id}": ${l}`)), tested: [...tested] }),
        };
    },
};
