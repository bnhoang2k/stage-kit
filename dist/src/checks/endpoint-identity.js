import { readLoaded, showView } from "./check.js";
import { compareStills } from "./handoff-read.js";
/** Two endpoint pictures must match within 1/255. */
const TOLERANCE = 1 / 255;
/**
 * Passes when every hand-off on the page equals side A alone at p = 0 and side B alone at p = 1, within 1/255 in the view's target. The reference
 * for "alone" is the side copied through by the stage (`handoffStill` with `solo`), not the hand-off's own render, so a hand-off cannot be its
 * own reference. The hand-offs are the ones that exist at load; `tested` lists them, so the gate prints a later one as untested. A page side draws nothing, so its reference is clear. The target is read before the finishing pass, so grain and dither do not count.
 */
export const check = {
    name: "endpoint-identity",
    subject: "handoff",
    async run(ctx) {
        const probe = await ctx.open();
        let handoffs;
        try {
            handoffs = (await readLoaded(probe)).handoffs.filter((x) => ctx.wants(x.at));
        }
        finally {
            await probe.close();
        }
        if (handoffs.length === 0)
            return { failures: [], tested: [], none: {}, na: "no hand-off exists at load" };
        const failures = [];
        for (const run of handoffs) {
            for (const [p, side, name] of [[0, 0, "A"], [1, 1, "B"]]) {
                const h = await ctx.open();
                try {
                    await showView(h, run.at);
                    const d = await compareStills(h, run.id, run.at, { p, reverse: false, solo: null }, { p, reverse: false, solo: side });
                    if (d.max > TOLERANCE) {
                        failures.push(`endpoint-identity: hand-off "${run.id}" at p = ${p} differs from side ${name} alone by ${(d.max * 255).toFixed(1)}/255 in view "${run.at}" at (${d.x}, ${d.y}); most allowed 1/255`);
                    }
                }
                finally {
                    await h.close();
                }
            }
        }
        return { failures, tested: handoffs.map((x) => x.id) };
    },
};
