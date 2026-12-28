import { inputMoments, oncePerRun } from "./check.js";
import { QUARTERS, beatEnds } from "./moments.js";
import { openToSeek, pictured } from "./view-page.js";
/** With `--log`, how far past the log's last input the page is sought before its hand-offs are listed, ms: enough steps to feed it. */
const PAST_INPUT_MS = 100;
/** The ends of the beats view `o` plays by itself, in page-clock ms: from the start, or with `--log` from the input moment that brought the view. */
export function endsOf(ctx, o) {
    const from = o.fed > 0 ? Math.round(inputMoments(ctx.log ?? [])[o.fed - 1].t * 1000) : 0;
    return beatEnds(o.view.sheet).map((e) => ({ id: e.id, ms: from + e.ms }));
}
/**
 * Visits on `page` every moment a check looks at for view `o`: the end of each beat the sheet plays on its own (`endsOf`), then the quarter points of
 * each of the view's hand-offs (`handoffStill`). With `--log` the hand-offs are listed after the log's last input, so one that a late input makes is
 * there. A view the scheduler does not update then (a second heavy one, a held one) is not drawn, and its moment says so (`reports` null): what it
 * last reported is an older picture's. So are the quarter points of a hand-off that a later one replaced, or that went with its view. A view that
 * stands with no run left has dropped one that threw, and the walk throws: the view would be read with old reports. `beatsOnly` leaves out the
 * hand-offs.
 */
export async function walkMoments(ctx, page, o, visit, beatsOnly = false) {
    const id = o.view.id;
    const { h } = page;
    const read = (s, label, more = {}) => {
        const v = s.views.find((x) => x.id === id);
        return visit({ label, beat: null, reports: v && pictured(v) ? v.lens : null, mode: v?.mode ?? "gone", probe: false, still: null, ...more });
    };
    const runs = (s) => s.handoffs.filter((x) => x.at === id).map((x) => x.id);
    // Listed at load too: a hand-off that throws during a seek is gone afterwards, and the still below must miss it rather than not know of it.
    const handoffs = new Set(runs(page.start));
    const ends = endsOf(ctx, o);
    let sought = 0;
    let s = page.start;
    for (const { id: beat, ms } of ends) {
        sought = ms;
        s = await page.seek(id, sought);
        await read(s, `at the end of beat "${beat}"`, { beat });
    }
    if (beatsOnly)
        return;
    const last = inputMoments(ctx.log ?? []).at(-1);
    if (last && Math.round(last.t * 1000) + PAST_INPUT_MS > sought)
        s = await page.seek(id, Math.round(last.t * 1000) + PAST_INPUT_MS);
    // Listed after the seeks, so a hand-off the log or a beat made is here too. A still pins its run, so these come last.
    for (const x of runs(s))
        handoffs.add(x);
    if (ends.length === 0 && handoffs.size === 0)
        await read(last ? s : await page.seek(id, 0), "after load", { probe: true });
    for (const handoff of handoffs) {
        for (const p of QUARTERS) {
            const found = await h.page.evaluate(({ id, handoff, p }) => {
                const stage = window.__stage;
                const runs = () => stage.state().handoffs.filter((x) => x.at === id);
                if (!runs().some((x) => x.id === handoff)) {
                    // Taken down with its view, or replaced: a view has one run, and a new one takes the old one's place. One that threw leaves none.
                    if (!stage.state().views.some((v) => v.id === id))
                        return "gone";
                    return runs().length > 0 ? "replaced" : "threw";
                }
                // A throw during the still itself still answers true, and drops the run.
                return stage.handoffStill(handoff, p, false, null) && runs().some((x) => x.id === handoff) ? "there" : "threw";
            }, { id, handoff, p });
            if (found === "threw")
                throw new Error(`hand-off "${handoff}" of view "${id}" was dropped before or at p = ${p} (it threw: see the page's console)`);
            const label = `at p = ${p} of hand-off "${handoff}"`;
            if (found === "there")
                await read(await h.stage("state"), label, { still: { handoff, p } });
            else
                await visit({ label, beat: null, reports: null, mode: found, probe: false, still: null });
        }
    }
}
/**
 * Holds each hand-off of a wanted view on page `h` at the quarter points of its progress, with its view in the middle of the window, and calls `visit`
 * at each. One whose view the scheduler does not update there shows nothing and is passed over. The stage's live loop is halted from the first.
 */
export async function walkStills(h, wants, visit) {
    for (const { id, at } of (await h.stage("state")).handoffs) {
        if (!wants(at))
            continue;
        await h.page.evaluate((view) => window.__stage.element(view)?.scrollIntoView({ block: "center", inline: "center", behavior: "instant" }), at);
        for (const p of QUARTERS) {
            await h.stage("handoffStill", id, p, false, null);
            if (pictured((await h.stage("state")).views.find((v) => v.id === at)))
                await visit();
        }
    }
}
/** Reads the view's target at `lights` (fractions of its box). It is read before the finishing pass. */
const readLights = (h, id, lights) => h.page.evaluate(({ id, lights }) => {
    const stage = window.__stage;
    const t = stage.target(id);
    if (!t)
        return null;
    return {
        float: t.float,
        device: stage.state().caps.float,
        values: lights.map((l) => {
            const x = Math.min(t.w - 1, Math.floor(l.x * t.w));
            // The target's first row is the bottom one.
            const y = Math.min(t.h - 1, Math.max(0, t.h - 1 - Math.floor(l.y * t.h)));
            const i = (y * t.w + x) * 4;
            return { x: l.x, y: l.y, value: Math.max(t.data[i], t.data[i + 1], t.data[i + 2]) };
        }),
    };
}, { id, lights });
/**
 * What `hdr-headroom` and `lens-focus` judge, read once for the two: every wanted view at its moments (`walkMoments`), on a page of its own. The view
 * is in the page's own window, in the middle of it, so one heavy view at a time is there to draw, and a page of sections as tall as the window keeps
 * its layout. A lens may first draw late, in a second beat or in the far side of a hand-off, so the views the walk saw no lens in are looked at too,
 * but on one page for all of them: only one that shows a lens there, or was not drawn, gets its own. A view nothing asks about is left out.
 */
export const viewReads = oncePerRun(async (ctx) => {
    const out = new Map();
    const wanted = (await ctx.listed()).views.filter((o) => ctx.wants(o.view.id));
    const lit = (o) => ctx.asks("hdr-headroom") && o.view.lights.length > 0;
    const walk = async (page, o) => {
        const r = { moments: [] };
        const read = async (m) => {
            const lights = m.beat === null || m.reports === null || !lit(o) ? [] : o.view.lights.filter((l) => l.beats === undefined || l.beats.includes(m.beat));
            if (m.reports !== null)
                await ctx.pictures.read(page.h, [o.view.id], "view moments", m.label);
            r.moments.push({ ...m, light: lights.length > 0 ? await readLights(page.h, o.view.id, lights) : null });
        };
        try {
            await walkMoments(ctx, page, o, read, !ctx.asks("lens-focus"));
        }
        catch (error) {
            r.threw = { error };
        }
        return r;
    };
    const bare = ctx.asks("lens-focus") ? wanted.filter((o) => !lit(o) && !o.lens) : [];
    if (bare.length > 1) {
        const page = await openToSeek(ctx, bare);
        try {
            for (const o of bare) {
                const r = await walk(page, o);
                if (!r.threw && r.moments.every((m) => m.reports?.length === 0))
                    out.set(o.view.id, r);
            }
        }
        finally {
            await page.h.close();
        }
    }
    for (const o of wanted) {
        if (out.has(o.view.id) || !(lit(o) || ctx.asks("lens-focus")))
            continue;
        const page = await openToSeek(ctx, [o]);
        try {
            out.set(o.view.id, await walk(page, o));
        }
        finally {
            await page.h.close();
        }
    }
    // In the page's order, whichever page each was read on.
    return new Map(wanted.flatMap(({ view: { id } }) => (out.has(id) ? [[id, out.get(id)]] : [])));
});
