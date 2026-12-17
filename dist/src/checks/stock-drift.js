import { readState } from "./check.js";
import { checkStock } from "../finish/stock.js";
/**
 * Fails when a view's grade has a value outside the stock's bands. The bands are a gate, judged on bar 02
 * (`finish/stock.ts`). A `plain` or `bypass` view applies no grade and is skipped; the gate's kit line names the `plain` views. The grade a
 * scene sets with `s.grade` is read at every scroll stop, each view once the stage has drawn it.
 */
export const check = {
    name: "stock-drift",
    async run(ctx) {
        const seen = new Map();
        await ctx.walk(async (h) => {
            for (const v of (await readState(h)).views) {
                if (!ctx.wants(v.id))
                    continue;
                if (v.finish !== "film")
                    continue;
                const drift = checkStock(v.grade);
                if (drift.length > 0)
                    seen.set(v.id, drift);
                else
                    seen.delete(v.id);
            }
        });
        return { failures: [...seen].flatMap(([id, lines]) => lines.map((l) => `stock-drift: scene "${id}": ${l}`)) };
    },
};
