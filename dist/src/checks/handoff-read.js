import { oncePerRun } from "./check.js";
import { openAtView, pictured, unpictured } from "./view-page.js";
/**
 * Draws hand-off `id` as `a`, then as `b`, and returns the largest difference between the two pictures of the view's target and where it is.
 * The target is read before the finishing pass, so no grain or dither lies between two equal pictures. It runs in the page, so the pictures never cross to the gate.
 * The caller scrolls the view into the window first (`openAtView`): the first still stops the stage's live loop, so a frame wait after it would never end.
 */
async function compareStills(ctx, h, id, at, a, b) {
    const { looks, d } = await h.page.evaluate(({ id, at, a, b }) => {
        const { __stage: stage, __gate: gate } = window;
        const there = () => stage.state().handoffs.some((x) => x.id === id);
        const take = (s) => {
            // A hand-off that throws as it draws the still is dropped, and the view's own scene would be compared with itself.
            if (!stage.handoffStill(id, s.p, s.reverse, s.solo) || !there())
                throw new Error(`the page has no hand-off "${id}" at p = ${s.p}`);
            const r = stage.target(at);
            if (!r)
                throw new Error(`view "${at}" has no target to read`);
            return r;
        };
        const x = take(a);
        const y = take(b);
        return { looks: [gate.look(x), gate.look(y)], d: gate.compare(x, y) };
    }, { id, at, a, b });
    ctx.pictures.note(at, "hand-off", `at p = ${a.p} of hand-off "${id}"`, looks[0]);
    ctx.pictures.note(at, "hand-off", `at p = ${b.p} of hand-off "${id}"`, looks[1]);
    return d;
}
/** src: `test/pages/handoff.test.ts` `reverse-mirror` (0.3 and 0.7). Not 0.5: there a reverse and a forward run are the same picture with no mirror at all. */
const MIRROR = [0.3, 0.7];
/** Why a check of hand-offs had nothing to test. */
export const NO_HANDOFF = "no hand-off exists at load or on the walk";
const caught = (work) => work.catch((threw) => ({ threw }));
/**
 * What `endpoint-identity` and `reverse-mirror` judge, read once for the two: every hand-off of a wanted view (`GateCtx.listed`: at load, on the walk,
 * or made by an input of the log), each on one page of its own, with its view in the window.
 */
export const handoffReads = oncePerRun(async (ctx) => {
    const out = [];
    const { views, handoffs: runs } = await ctx.listed();
    for (const { id, at, y, fed } of runs) {
        if (!ctx.wants(at))
            continue;
        // With a log, a view may be listed long before an input opens it: until then it is held, and its hand-off with it.
        const { h, view } = await openAtView(ctx, at, { y, fed: Math.max(fed, views.find((o) => o.view.id === at)?.active ?? 0) });
        try {
            const still = (p, reverse = false, solo = null) => ({ p, reverse, solo });
            const { handoffs } = await h.stage("state");
            const r = { id, at, ends: [], mirror: { threw: new Error("not asked") } };
            out.push(r);
            if (!pictured(view)) {
                r.missed = unpictured(at, view?.mode);
                continue;
            }
            if (!handoffs.some((x) => x.id === id && x.at === at) && handoffs.some((x) => x.at === at)) {
                r.missed = `a later hand-off of view "${at}" had taken its place`;
                continue;
            }
            if (ctx.asks("endpoint-identity")) {
                r.ends = await caught((async () => [
                    { p: 0, side: "A", d: await compareStills(ctx, h, id, at, still(0), still(0, false, 0)) },
                    { p: 1, side: "B", d: await compareStills(ctx, h, id, at, still(1), still(1, false, 1)) },
                ])());
            }
            if (ctx.asks("reverse-mirror")) {
                r.mirror = await caught((async () => {
                    const apart = await compareStills(ctx, h, id, at, still(MIRROR[0]), still(MIRROR[1]));
                    const pairs = [];
                    for (const p of MIRROR)
                        pairs.push({ p, d: await compareStills(ctx, h, id, at, still(p, true), still(1 - p)) });
                    return { apart, pairs };
                })());
            }
        }
        finally {
            await h.close();
        }
    }
    return out;
});
