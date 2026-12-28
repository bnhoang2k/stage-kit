import { apart } from "./check.js";
import { NO_HANDOFF, handoffReads } from "./handoff-read.js";
/** Two endpoint pictures must match within 1/255. */
const TOLERANCE = 1 / 255;
/**
 * Passes when every hand-off the page shows equals side A alone at p = 0 and side B alone at p = 1, within 1/255 in the view's target. The reference
 * for "alone" is the side copied through by the stage (`handoffStill` with `solo`), not the hand-off's own render, so a hand-off cannot be its
 * own reference. The hand-offs are those at load and on the walk, and with `--log` those its inputs make; one whose view is not drawn is untested. A
 * page side draws nothing, so its reference is clear. The target is read before the finishing pass, so grain and dither do not count.
 */
export const check = {
    name: "endpoint-identity",
    subject: "handoff",
    lists: true,
    async run(ctx) {
        const reads = await handoffReads(ctx);
        if (reads.length === 0)
            return { failures: [], tested: [], none: {}, na: NO_HANDOFF };
        const failures = [];
        const tested = [];
        const untested = [];
        for (const { id, at, missed, ends } of reads) {
            if (missed !== undefined) {
                untested.push(`hand-off "${id}": ${missed}`);
                continue;
            }
            if ("threw" in ends)
                throw ends.threw;
            tested.push(id);
            for (const { p, side, d } of ends) {
                if (!(d.max <= TOLERANCE)) {
                    failures.push(`endpoint-identity: hand-off "${id}" at p = ${p} differs from side ${side} alone by ${apart(d.max)} in view "${at}" at (${d.x}, ${d.y}); most allowed 1/255`);
                }
            }
        }
        return { failures, tested, untested };
    },
};
