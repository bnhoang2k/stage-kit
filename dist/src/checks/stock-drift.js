import { exercised, readState } from "./check.js";
import { checkStock } from "../finish/stock.js";
/**
 * Fails when a view's grade has a value outside the stock's bands. The bands are a gate, judged on bar 02
 * (`finish/stock.ts`). A `plain` or `bypass` view applies no grade and is skipped; the gate's kit line names the `plain` views. The grade a
 * scene sets with `s.grade` is read at every scroll stop. `tested`: the film views whose scene ran (`exercised`): a held view still has the default
 * grade, which says nothing about the one its scene will set.
 */
export const check = {
    name: "stock-drift",
    subject: "view",
    async run(ctx) {
        const seen = new Map();
        const tested = new Set();
        await ctx.walk(async (h) => {
            const s = await readState(h);
            for (const v of s.views) {
                if (!ctx.wants(v.id))
                    continue;
                if (v.finish !== "film") {
                    tested.add(v.id); // read, and it declares that it has no grade to hold to the bands
                    continue;
                }
                if (exercised(s, v.id))
                    tested.add(v.id);
                const drift = checkStock(v.grade);
                if (drift.length > 0)
                    seen.set(v.id, drift);
                else
                    seen.delete(v.id);
            }
        });
        return { failures: [...seen].flatMap(([id, lines]) => lines.map((l) => `stock-drift: scene "${id}": ${l}`)), tested: [...tested] };
    },
};
