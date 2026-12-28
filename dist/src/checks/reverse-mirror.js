import { apart } from "./check.js";
import { NO_HANDOFF, handoffReads } from "./handoff-read.js";
/** The tolerance (the same 1/255 as `endpoint-identity`: both compare two pictures of one view target). */
const TOLERANCE = 1 / 255;
/**
 * Passes when a reversed hand-off at its own progress p equals the forward one at 1 - p, at 0.3 and 0.7, within 1/255 in the view's target. The
 * hand-offs are the ones `endpoint-identity` tests, each on the same page.
 * When the forward pictures at 0.3 and 0.7 are equal a missing mirror could not be told: it warns, and the hand-off is untested.
 */
export const check = {
    name: "reverse-mirror",
    subject: "handoff",
    lists: true,
    async run(ctx) {
        const reads = await handoffReads(ctx);
        if (reads.length === 0)
            return { failures: [], tested: [], none: {}, na: NO_HANDOFF };
        const failures = [];
        const warnings = [];
        const tested = [];
        const untested = [];
        for (const { id, at, missed, mirror } of reads) {
            if (missed !== undefined) {
                untested.push(`hand-off "${id}": ${missed}`);
                continue;
            }
            if ("threw" in mirror)
                throw mirror.threw;
            // Then nothing of the mirror was measured, so the hand-off is not among the tested.
            if (mirror.apart.max > TOLERANCE)
                tested.push(id);
            else
                warnings.push(`reverse-mirror: hand-off "${id}" draws the same at p = 0.3 and 0.7, so a missing mirror could not be told`);
            const off = mirror.pairs.find(({ d }) => !(d.max <= TOLERANCE));
            if (off)
                failures.push(`reverse-mirror: hand-off "${id}" reversed at ${off.p} differs from forward at ${(1 - off.p).toFixed(1)} by ${apart(off.d.max)} in view "${at}" at (${off.d.x}, ${off.d.y}); most allowed 1/255`);
        }
        return { failures, warnings, tested, untested };
    },
};
