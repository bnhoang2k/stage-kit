import { endsOf, viewReads } from "./view-moments.js";
import { unpictured } from "./view-page.js";
/** The frame must hold values above 1.0. */
const WHITE = 1.0;
/**
 * Passes when the view's target holds a value above 1.0 (in at least one colour channel) at each point where the scene declares a light
 * (`SceneDef.lights`, fractions of the view's box). The page seeks to the end of each beat the sheet plays on its own, so a read never lands while a
 * beat is still moving, and each light is read at the ends of the beats it is lit in (`beats`, default every beat). The view is in the window
 * (`viewReads`), and one the scheduler does not update there is printed as untested. The target is read before the finishing pass. With no declared
 * light the check is `n/a`. An 8-bit target cannot hold a value above 1.0: a view that has one (`SceneDef.resample`) is left out, and a page with no
 * other lit view is `n/a`. A light named for a beat the sheet never plays by itself gets a warning.
 */
export const check = {
    name: "hdr-headroom",
    subject: "view",
    lists: true,
    async run(ctx) {
        const views = (await ctx.listed()).views.filter((o) => ctx.wants(o.view.id));
        const lit = views.filter((o) => o.view.lights.length > 0);
        const none = Object.fromEntries(views.filter((o) => !lit.includes(o)).map((o) => [o.view.id, "its scene declares no light"]));
        if (lit.length === 0)
            return { failures: [], tested: [], none, na: "no scene declares a light (SceneDef.lights)" };
        const tested = [];
        const failures = [];
        const warnings = [];
        const untested = [];
        /** False once a lit view was read on a device with no float target at all. */
        let device = true;
        const reads = await viewReads(ctx);
        for (const o of lit) {
            const { id, lights } = o.view;
            const ends = endsOf(ctx, o);
            if (ends.length === 0) {
                warnings.push(`hdr-headroom: view "${id}" declares a light but no beat of its sheet plays on its own, so it was not read`);
                continue;
            }
            for (const l of lights) {
                if (l.beats && !l.beats.some((b) => ends.some((e) => e.id === b)))
                    warnings.push(`hdr-headroom: view "${id}" light (${l.x}, ${l.y}) is lit in beat(s) ${l.beats.map((b) => `"${b}"`).join(", ")}, which the sheet never plays by itself, so it was not read`);
            }
            const r = reads.get(id);
            const atEnds = r?.moments.filter((m) => m.beat !== null) ?? [];
            for (const m of atEnds) {
                if (m.reports === null) {
                    untested.push(`${unpictured(id, m.mode)} ${m.label}`);
                    continue;
                }
                if (!m.light)
                    continue;
                if (!m.light.float) {
                    none[id] = "its target holds 8 bits, which cannot hold a value above 1.0";
                    device = m.light.device;
                    break;
                }
                if (!tested.includes(id))
                    tested.push(id);
                for (const { x, y, value } of m.light.values) {
                    if (!(value > WHITE))
                        failures.push(`hdr-headroom: view "${id}" holds ${value.toFixed(3)} at its light (${x}, ${y}) ${m.label}; the value must be above 1.0`);
                }
            }
            // The walk ended before the last beat was read. One that ended later, in a hand-off, took nothing from this check.
            if (r?.threw && atEnds.length < ends.length)
                throw r.threw.error;
        }
        const na = lit.every((o) => o.view.id in none) ? `${device ? "every view with a declared light has an 8-bit target" : "this device draws 8-bit targets"}, which cannot hold a value above 1.0` : undefined;
        return { failures, warnings, untested, tested, none, ...(na !== undefined && { na }) };
    },
};
