import { FRAME_WAIT_MS, NoFrameError, loaded, playLog, readLoaded, readState, showView, waitFrames } from "./check.js";
import { DEFAULT_HOLD, beatDurations, beatParents, mainLine } from "../clock/beat-clock.js";
import { drive } from "./page-driver.js";
/** src: `test/pages/page.test.ts` `reduced-collapse`: two frames "0.5 s apart" of page time. */
const APART = 0.5;
/** Nothing but opacity changes. A colour moving by 1/255 of a channel is rounding, the tolerance for equal pictures (`endpoint-identity`). */
const TOLERANCE = 1 / 255;
/**
 * Passes when, under reduced motion, two frames 0.5 s of page time apart differ only in opacity after EACH beat has landed. The check sets reduced
 * motion (`<html data-motion="reduced">`), scrolls each view into the window, and for each beat that plays on its own (the first, then each one the
 * clock moves on to by itself) waits for it to land: the clock is at that beat and every beat up to it is at its end. It then reads the view's target
 * twice, 0.5 s apart, before the finishing pass. Colour is compared with the alpha divided out (the canvas is premultiplied), only where both frames have
 * alpha above 1/255: a change in alpha alone is an opacity change and is allowed. A page's own opacity pulse sits on the placeholder, which is not in
 * the target. A beat that does not land within its bound (the previous beat's delay, length and hold, plus 1 s, in page time) is a failure line.
 * A pair that straddles the clock moving to the next beat is not compared, and the beat is printed as untested.
 *
 * With `--log`, the views are the ones the log reaches or opens (`opened`). Each page plays the log under reduced motion (`playLog`: its scrolls, then
 * its input moments at the log's own pace, ending where the viewer left the page); after each input moment, when the view is drawn, its beat then
 * is sampled the same way, with the longest beat of its sheet (delay, length and hold, plus 1 s) as the bound. A view no input drew is not tested.
 */
export const check = {
    name: "reduced-collapse",
    subject: "view",
    async run(ctx) {
        // With --log, the views are the ones the log reaches or opens (`opened`: a page plays it), not only those listed once its scrolls are done.
        const opened = await ctx.opened();
        let views;
        if (opened)
            views = opened.map((o) => o.view).filter((v) => ctx.wants(v.id));
        else {
            const probe = await ctx.open();
            try {
                views = (await readLoaded(probe)).views.filter((v) => ctx.wants(v.id));
            }
            finally {
                await probe.close();
            }
        }
        if (views.length === 0)
            return { failures: [], tested: [], na: "the page has no view" };
        const failures = [];
        const tested = [];
        const straddled = new Set();
        for (const v of views) {
            // A fresh page per view: under reduced motion every clock runs on, so a beat the first view waited through would be over for the next.
            const h = await ctx.open();
            try {
                await h.page.evaluate(() => (document.documentElement.dataset["motion"] = "reduced"));
                await drive(h);
                if (!opened)
                    await loaded(h, v.id);
                await waitFrames(h, 3);
                const durs = beatDurations(v.sheet);
                const beats = v.sheet.beats;
                const parents = beatParents({ beats });
                // In the window first: a view that is not drawn is held, and its clock does not move.
                // With a log, the view stays where the viewer left it (`reach` ends at the log's last scroll); a view held until a click opens it is not
                // drawn yet, so its beats are sampled only as the log's inputs reach it.
                if (!ctx.log)
                    await showView(h, v.id);
                /** True once a beat of the view was judged: two frames compared, or a beat that never landed. */
                let compared = false;
                /** Waits for beat `i` (-1: the beat the view is at) to land within `bound` s of page time, then compares two reads 0.5 s apart. False on a failure. */
                const sample = async (i, bound) => {
                    const landed = await h.page.evaluate(({ id, i, bound, limit, parents }) => {
                        const w = window;
                        const t0 = w.__stage.state().t;
                        return w.__gate.eachFrame(limit, ({ s }) => {
                            const view = s.views.find((x) => x.id === id);
                            const at = i < 0 ? view.beat : i;
                            // Landed: the beats that lead to the beat are built, every other beat is empty (`onBeatPath`, written out for the page).
                            const on = (k) => {
                                for (let j = at; j >= 0; j = parents[j] ?? -1)
                                    if (j === k)
                                        return true;
                                return false;
                            };
                            if (view.beat === at && view.p.every((x, k) => (on(k) ? x === 1 : x === 0)))
                                return "landed";
                            return s.t - t0 > bound ? "late" : undefined;
                        });
                    }, { id: v.id, i, bound, limit: FRAME_WAIT_MS, parents });
                    if (landed === "stalled")
                        throw new NoFrameError();
                    if (i < 0)
                        i = (await readState(h)).views.find((x) => x.id === v.id)?.beat ?? 0;
                    if (landed === "late") {
                        compared = true;
                        failures.push(`reduced-collapse: under reduced motion beat "${beats[i].id}" of view "${v.id}" did not land within ${bound.toFixed(1)} s of page time`);
                        return false;
                    }
                    const m = await h.page.evaluate(({ id, i, apart, tol, limit }) => {
                        const w = window;
                        const first = w.__stage.target(id);
                        const a = first && new Float32Array(first.data);
                        const startT = w.__stage.state().t;
                        return w.__gate.eachFrame(limit, ({ s }) => {
                            if (s.views.find((x) => x.id === id)?.beat !== i)
                                return { straddled: true };
                            if (s.t - startT < apart)
                                return undefined;
                            const r = w.__stage.target(id);
                            if (!a || !r)
                                return { missing: true };
                            const eps = 1 / 255;
                            let max = 0;
                            let where = 0;
                            let n = 0;
                            for (let k = 0; k < a.length; k += 4) {
                                const aa = a[k + 3];
                                const ba = r.data[k + 3];
                                // Colour only where both frames are drawn: a pixel that fades in or out is an opacity change.
                                if (aa <= eps || ba <= eps)
                                    continue;
                                let d = 0;
                                for (let c = 0; c < 3; c++)
                                    d = Math.max(d, Math.abs(a[k + c] / aa - r.data[k + c] / ba));
                                if (d > tol)
                                    n++;
                                if (d > max) {
                                    max = d;
                                    where = k / 4;
                                }
                            }
                            return { max, x: where % r.w, y: Math.floor(where / r.w), n };
                        });
                    }, { id: v.id, i: i, apart: APART, tol: TOLERANCE, limit: FRAME_WAIT_MS });
                    if (m === "stalled")
                        throw new NoFrameError();
                    if ("missing" in m)
                        throw new Error(`view "${v.id}" has no target to read`);
                    if ("straddled" in m) {
                        straddled.add(`view "${v.id}", beat "${beats[i].id}": the clock moved on within ${APART} s of the landing`);
                        return true;
                    }
                    compared = true;
                    if (m.max > TOLERANCE) {
                        failures.push(`reduced-collapse: under reduced motion view "${v.id}" changed colour by ${(m.max * 255).toFixed(1)}/255 at (${m.x}, ${m.y}) over ${APART} s after beat "${beats[i].id}" landed (${m.n} pixels moved); only opacity may change`);
                        return false;
                    }
                    return true;
                };
                let ok = true;
                // The line the sheet plays by itself. A side beat (`after`) is reached only by an input, so only a log reaches it.
                const line = ctx.log ? [] : mainLine(parents);
                for (const [n, i] of line.entries()) {
                    const before = line[n - 1] ?? -1;
                    const prev = beats[before];
                    // Beat 0 lands at once under reduced motion. A later beat lands when the beat before it moves on.
                    const bound = prev ? (prev.delay ?? 0) + (durs[before] ?? 0) + (prev.hold ?? DEFAULT_HOLD) + 1 : 1;
                    if (!(await sample(i, bound))) {
                        ok = false;
                        break;
                    }
                    // The next beat is sampled only when this one moves on by itself.
                    if (beats[i].drive !== "time")
                        break;
                }
                // With a log: the page plays it live (`playLog`, at the log's pace, ending where the viewer left the page), and after each input moment, when
                // the view is drawn, its beat is landed and sampled. The play stops at a failure, or once the view was sampled and is gone.
                if (ok && ctx.log) {
                    const longest = Math.max(1, ...beats.map((b, k) => (b.delay ?? 0) + (durs[k] ?? 0) + (b.hold ?? DEFAULT_HOLD) + 1));
                    await playLog(h, ctx.log, {
                        after: async () => {
                            const now = (await readState(h)).views.find((x) => x.id === v.id);
                            if (!now?.drawn)
                                return compared && !now;
                            if (!(await sample(-1, longest))) {
                                ok = false;
                                return true;
                            }
                            return false;
                        },
                    });
                }
                // A failure still counts as tested: the view was compared, and a second "views:" line would hide the real one.
                if (compared)
                    tested.push(v.id);
            }
            finally {
                await h.close();
            }
        }
        return { failures, tested, untested: [...straddled] };
    },
};
