import { inputMoments, loadLog, loaded, readLoaded, tallWindow } from "./check.js";
import { beatEnds } from "./moments.js";
/** The frame must hold values above 1.0. */
const WHITE = 1.0;
/**
 * Passes when the view's target holds a value above 1.0 (in at least one colour channel) at each point where the scene declares a light
 * (`SceneDef.lights`, fractions of the view's box). The page seeks to the end of each beat the sheet plays on its own, so a read never lands while a
 * beat is still moving, and each light is read at the ends of the beats it is lit in (`beats`, default every beat). The window is made as tall as the
 * page, so every view is drawn after the seek. The target is read before the finishing pass. With no declared light the check is `n/a`; so is a
 * device with 8-bit targets only, which cannot hold a value above 1.0. A light named for a beat the sheet never plays by itself gets a warning.
 * With `--log`, the views are the ones the log reaches or opens (`opened`); each page loads the log, so every seek replays it, and a view's beat ends
 * count from the input moment that opened it.
 */
export const check = {
    name: "hdr-headroom",
    subject: "view",
    async run(ctx) {
        // With --log, the views are the ones the log reaches or opens (`opened`), and each is read from the input moment that opened it: the seek
        // replays the log, and the view's beats count from its mount.
        const opened = await ctx.opened();
        let views;
        if (opened) {
            const moments = inputMoments(ctx.log ?? []);
            views = opened.map((o) => ({ view: o.view, from: o.fed > 0 ? Math.round(moments[o.fed - 1].t * 1000) : 0 }));
        }
        else {
            const probe = await ctx.open();
            try {
                views = (await readLoaded(probe)).views.map((view) => ({ view, from: 0 }));
            }
            finally {
                await probe.close();
            }
        }
        const lit = views.filter(({ view: v }) => v.lights.length > 0 && ctx.wants(v.id)).map(({ view: v, from }) => ({ id: v.id, lights: v.lights, ends: beatEnds(v.sheet).map((e) => ({ id: e.id, ms: from + e.ms })) }));
        const none = Object.fromEntries(views.filter(({ view: v }) => v.lights.length === 0).map(({ view: v }) => [v.id, "its scene declares no light"]));
        if (lit.length === 0)
            return { failures: [], tested: [], none, na: "no scene declares a light (SceneDef.lights)" };
        const tested = [];
        const failures = [];
        const warnings = [];
        for (const { id, lights, ends } of lit) {
            if (ends.length === 0) {
                warnings.push(`hdr-headroom: view "${id}" declares a light but no beat of its sheet plays on its own, so it was not read`);
                continue;
            }
            for (const l of lights) {
                if (l.beats && !l.beats.some((b) => ends.some((e) => e.id === b)))
                    warnings.push(`hdr-headroom: view "${id}" light (${l.x}, ${l.y}) is lit in beat(s) ${l.beats.map((b) => `"${b}"`).join(", ")}, which the sheet never plays by itself, so it was not read`);
            }
            const h = await ctx.open();
            try {
                await loaded(h, id);
                await tallWindow(h);
                await loadLog(h, ctx.log);
                for (const { id: beat, ms } of ends) {
                    const here = lights.filter((l) => l.beats === undefined || l.beats.includes(beat));
                    if (here.length === 0)
                        continue;
                    const r = await h.page.evaluate(async ({ id, here, ms }) => {
                        const stage = window.__stage;
                        // A seek held at the pending barrier draws later: read only once it has.
                        await stage.seek(ms);
                        const t = stage.target(id);
                        if (!t)
                            return null;
                        return {
                            float: t.float,
                            values: here.map((l) => {
                                const x = Math.min(t.w - 1, Math.floor(l.x * t.w));
                                // The target's first row is the bottom one.
                                const y = Math.min(t.h - 1, Math.max(0, t.h - 1 - Math.floor(l.y * t.h)));
                                const i = (y * t.w + x) * 4;
                                return Math.max(t.data[i], t.data[i + 1], t.data[i + 2]);
                            }),
                        };
                    }, { id, here, ms });
                    if (!r)
                        throw new Error(`view "${id}" has no target to read`);
                    if (!r.float)
                        return { failures: [], tested: [], na: "this device draws 8-bit targets, which cannot hold a value above 1.0" };
                    if (!tested.includes(id))
                        tested.push(id);
                    r.values.forEach((v, i) => {
                        const l = here[i];
                        if (!(v > WHITE))
                            failures.push(`hdr-headroom: view "${id}" holds ${v.toFixed(3)} at its light (${l.x}, ${l.y}) at the end of beat "${beat}"; the value must be above 1.0`);
                    });
                }
            }
            finally {
                await h.close();
            }
        }
        return { failures, warnings, tested, none };
    },
};
