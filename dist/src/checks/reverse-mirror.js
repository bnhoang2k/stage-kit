import { readLoaded, showView } from "./check.js";
import { compareStills } from "./handoff-read.js";
/** The tolerance (the same 1/255 as `endpoint-identity`: both compare two pictures of one view target). */
const TOLERANCE = 1 / 255;
/** src: `test/pages/handoff.test.ts` `reverse-mirror` (0.3 and 0.7). Not 0.5: there a reverse and a forward run are the same picture with no mirror at all. */
const PROGRESS = [0.3, 0.7];
/**
 * Passes when a reversed hand-off at its own progress p equals the forward one at 1 - p, at 0.3 and 0.7, within 1/255 in the view's target.
 * It warns when the forward pictures at 0.3 and 0.7 are equal, since a missing mirror could not then be told.
 */
export const check = {
    name: "reverse-mirror",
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
        const warnings = [];
        for (const run of handoffs) {
            const h = await ctx.open();
            try {
                await showView(h, run.at);
                const apart = await compareStills(h, run.id, run.at, { p: PROGRESS[0], reverse: false, solo: null }, { p: PROGRESS[1], reverse: false, solo: null });
                if (apart.max <= TOLERANCE)
                    warnings.push(`reverse-mirror: hand-off "${run.id}" draws the same at p = 0.3 and 0.7, so a missing mirror could not be told`);
                for (const p of PROGRESS) {
                    const d = await compareStills(h, run.id, run.at, { p, reverse: true, solo: null }, { p: 1 - p, reverse: false, solo: null });
                    if (d.max > TOLERANCE) {
                        failures.push(`reverse-mirror: hand-off "${run.id}" reversed at ${p} differs from forward at ${(1 - p).toFixed(1)} by ${(d.max * 255).toFixed(1)}/255 in view "${run.at}" at (${d.x}, ${d.y}); most allowed 1/255`);
                        break;
                    }
                }
            }
            finally {
                await h.close();
            }
        }
        return { failures, warnings, tested: handoffs.map((x) => x.id) };
    },
};
