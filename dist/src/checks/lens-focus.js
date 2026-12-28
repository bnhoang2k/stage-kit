import { viewReads } from "./view-moments.js";
import { unpictured } from "./view-page.js";
/** The most blur a subject may have, as a share of the frame's height: one pixel of a picture 1080 lines high. */
const FOCUS_LIMIT = 1 / 1080;
/**
 * Passes when the subject of every lens (`createLens`) is sharp at each moment of `walkMoments`: the end of each beat the sheet plays on its
 * own, and the quarter points of each hand-off of the view. It judges what the lens reports of its own values, not pixels, so it covers focus at
 * the subject's centre only: not motion blur, nor the near and far ends of a large subject. A subject out of the frame is skipped, and a view judged
 * at no moment is printed as untested, as is each moment at which the view was not drawn. A shot with `soft: true` is blurred on purpose: it
 * passes, with a warning. A lens reports nothing where it draws no effects, so a page with no lens, or a device with no float targets, is `n/a`.
 */
export const check = {
    name: "lens-focus",
    subject: "view",
    lists: true,
    async run(ctx) {
        const tested = [];
        const failures = [];
        /** By view: whether it was ever read drawn, whether a lens ever reported, its soft moments, and the moments it was not drawn (by mode). */
        const seen = new Map();
        for (const [id, { moments, threw }] of await viewReads(ctx)) {
            if (threw)
                throw threw.error;
            const v = { drawn: false, reported: false, soft: new Set(), missed: new Map() };
            seen.set(id, v);
            for (const { label: when, reports, mode, probe } of moments) {
                if (reports === null) {
                    v.missed.set(mode, [...(v.missed.get(mode) ?? []), when]);
                    continue;
                }
                v.drawn = true;
                if (reports.length > 0)
                    v.reported = true;
                // The read after load only says whether there is a lens: it is no moment the shot must be sharp at.
                if (probe)
                    continue;
                for (const r of reports) {
                    // A pose that is no number stands in no frame, and no blur of it is meant so.
                    if (Number.isNaN(r.blur)) {
                        if (!tested.includes(id))
                            tested.push(id);
                        failures.push(`lens-focus: view "${id}" has no focus ${when}: its subject's blur is NaN, no number, so its place, the camera's, the focus or the aperture is none`);
                        continue;
                    }
                    if (!r.inFrame)
                        continue;
                    if (!tested.includes(id))
                        tested.push(id);
                    if (r.soft)
                        v.soft.add(when);
                    else if (!(r.blur <= FOCUS_LIMIT)) {
                        failures.push(`lens-focus: view "${id}" is out of focus ${when}: its subject's blur is ${r.blur.toFixed(5)} of the frame's height (${(r.blur * 1080).toFixed(1)} px of a 1080-line picture); the most allowed is 1/1080 (1 px), unless the shot sets soft: true`);
                    }
                }
            }
        }
        const none = {};
        const warnings = [];
        const untested = [];
        for (const [id, v] of seen) {
            if (v.soft.size > 0)
                warnings.push(`lens-focus: view "${id}" blurs its subject on purpose (soft: true) ${[...v.soft].join(", ")}`);
            for (const [mode, moments] of v.missed)
                untested.push(`${mode === "replaced" ? `view "${id}" was not read (its hand-off was replaced)` : unpictured(id, mode)} ${moments.join(", ")}`);
            // A view never drawn is left out: nothing says whether it draws a lens.
            if (v.drawn && !v.reported)
                none[id] = "its scene draws no lens";
        }
        const na = [...seen.keys()].every((id) => id in none) ? "no view reports a lens (createLens, which reports only where it draws its effects)" : undefined;
        return { failures, warnings, untested, tested, none, ...(na !== undefined && { na }) };
    },
};
