import { FRAME_WAIT_MS, NoFrameError, NoStageError, loaded, playLog, readState, waitFrames } from "./check.js";
import { DEFAULT_HOLD, beatDurations, beatParents, mainLine } from "../clock/beat-clock.js";
import { centre, openAtView, pictured, unpictured, viewOf } from "./view-page.js";
/** src: `test/pages/page.test.ts` `reduced-collapse`: two frames "0.5 s apart" of page time. */
const APART = 0.5;
/** Nothing but opacity changes. A colour moving by 1/255 of a channel is rounding, the tolerance for equal pictures (`endpoint-identity`). */
const TOLERANCE = 1 / 255;
/**
 * Passes when, under reduced motion, two frames 0.5 s of page time apart differ only in opacity after EACH beat has landed. The check opens the
 * page as a visitor whose system asks for reduced motion (`prefers-reduced-motion`), brings each view into the window (one the scheduler does not
 * update there is untested), and for each beat that plays on its own (the first, then each one the clock moves on to by itself) waits for it to land: the clock is at that beat and every beat up to it is at its end. It then reads the view's target
 * twice, 0.5 s apart, before the finishing pass. Colour is compared with the alpha divided out (the canvas is premultiplied), only where both frames have
 * alpha above 1/255: a change in alpha alone is an opacity change and is allowed. A page's own opacity pulse sits on the placeholder, which is not in
 * the target. A beat that does not land within its bound (the previous beat's delay, length and hold, plus 1 s, in page time) is a failure line.
 * A pair that straddles the clock moving to the next beat, or the view leaving the window, is not compared, and the beat is printed as untested.
 *
 * With `--log`, the views are the ones the log reaches or opens (`GateCtx.listed`). Each page plays the log under reduced motion (`playLog`: its scrolls, then
 * its input moments at the log's own pace, ending where the viewer left the page); after each input moment, when the view is drawn, its beat then
 * is sampled the same way, with the longest beat of its sheet (delay, length and hold, plus 1 s) as the bound. A view no input drew is not tested.
 */
export const check = {
    name: "reduced-collapse",
    subject: "view",
    lists: true,
    async run(ctx) {
        const views = (await ctx.listed()).views.filter((o) => ctx.wants(o.view.id));
        if (views.length === 0)
            return { failures: [], tested: [], na: "the page has no view" };
        const failures = [];
        const tested = [];
        const untested = [];
        const straddled = new Set();
        for (const o of views) {
            const v = o.view;
            // A fresh page per view: under reduced motion every clock runs on, so a beat the first view waited through would be over for the next.
            // The page has reduced motion from its first script on: a scene may read it when it is made or first shown. And beat 0 of a view in the first window
            // would be over before a slow page has loaded, so the wait ends once the page lists the view. A log plays on a page that has loaded, as for every check.
            const open = async () => {
                const h = await ctx.open("", { reducedMotion: true, wait: ctx.log ? "load" : "commit" });
                try {
                    if (!ctx.log)
                        await loaded(h, { enough: (s) => s.views.some((x) => x.id === v.id) });
                    return h;
                }
                catch (e) {
                    await h.close();
                    throw e;
                }
            };
            // In the window first: a view that is not drawn is held, and its clock does not move. With a log the page is as it loads, and the view
            // comes where the viewer left it (`playLog` ends at the log's last scroll): its beats are sampled as the log's inputs reach it.
            const at = await (ctx.log ? open().then((h) => ({ h, view: undefined })) : openAtView(ctx, v.id, o, open)).catch((e) => {
                if (e instanceof NoStageError)
                    return null;
                throw e;
            });
            if (at === null) {
                // It had one without reduced motion. A page that broke on the wish for less motion looks just like one that means to stand still, so neither passes.
                tested.push(v.id);
                failures.push("reduced-collapse: under reduced motion the page makes no stage (it broke, or it shows something still: then leave this check out)");
                break;
            }
            const { h, view } = at;
            try {
                /** Whether the view has a picture, once the page's work (the scene of the view itself, or of one before it) is done or it has one. */
                const shows = async () => {
                    await loaded(h, { enough: (s) => pictured(s.views.find((x) => x.id === v.id)) });
                    await waitFrames(h, 3);
                    if ((await viewOf(h, v.id))?.drawn === false) {
                        // Something that loaded late above the view has pushed it out of the window.
                        await centre(h, v.id);
                        await waitFrames(h, 3);
                    }
                    return pictured(await viewOf(h, v.id));
                };
                if (!ctx.log && !pictured(view) && !(await shows())) {
                    // Held. When it draws without reduced motion, that is what holds it: its beats never land, and the samples below say so.
                    await h.page.emulateMedia({ reducedMotion: "no-preference" });
                    const free = await shows();
                    await h.page.emulateMedia({ reducedMotion: "reduce" });
                    await waitFrames(h, 3);
                    if (!free) {
                        // The page shows something still in its place, or the scene broke on the wish for less motion.
                        const mode = (await viewOf(h, v.id))?.mode;
                        if (mode === "failed") {
                            tested.push(v.id);
                            failures.push(`reduced-collapse: under reduced motion the scene of view "${v.id}" failed`);
                        }
                        else
                            untested.push(unpictured(v.id, mode));
                        continue;
                    }
                }
                const durs = beatDurations(v.sheet);
                const beats = v.sheet.beats;
                const parents = beatParents({ beats });
                /** True once a beat of the view was judged: two frames compared, or a beat that never landed. */
                let compared = false;
                /** Waits for beat `i` (-1: the beat the view is at) to land within `bound` s of page time, then compares two reads 0.5 s apart. False on a failure. */
                const sample = async (i, bound) => {
                    const land = () => h.page.evaluate(({ id, i, bound, limit, parents }) => {
                        const w = window;
                        const t0 = w.__stage.state().t;
                        return w.__gate.eachFrame(limit, ({ s }) => {
                            const view = s.views.find((x) => x.id === id);
                            if (!view)
                                return "gone";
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
                    let landed = await land();
                    // Pushed out of the window as above. Its clock stands there.
                    if (landed === "late" && !ctx.log && (await viewOf(h, v.id))?.drawn === false) {
                        await centre(h, v.id);
                        landed = await land();
                    }
                    if (landed === "stalled")
                        throw new NoFrameError();
                    if (landed === "gone") {
                        untested.push(unpictured(v.id));
                        return false;
                    }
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
                            const view = s.views.find((x) => x.id === id);
                            if (view?.beat !== i || !view.drawn)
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
                            let compared = 0;
                            for (let k = 0; k < a.length; k += 4) {
                                const aa = a[k + 3];
                                const ba = r.data[k + 3];
                                // Colour only where both frames are drawn: a pixel that fades in or out is an opacity change.
                                if (aa <= eps || ba <= eps)
                                    continue;
                                compared++;
                                let d = 0;
                                for (let c = 0; c < 3; c++)
                                    d = Math.max(d, Math.abs(a[k + c] / aa - r.data[k + c] / ba));
                                // A colour that is no number: `look` finds it.
                                if (d > tol)
                                    n++;
                                if (d > max) {
                                    max = d;
                                    where = k / 4;
                                }
                            }
                            return { max, x: where % r.w, y: Math.floor(where / r.w), n, compared, looks: [w.__gate.look({ ...r, data: a }), w.__gate.look(r)] };
                        });
                    }, { id: v.id, i: i, apart: APART, tol: TOLERANCE, limit: FRAME_WAIT_MS });
                    if (m === "stalled")
                        throw new NoFrameError();
                    if ("missing" in m)
                        throw new Error(`view "${v.id}" has no target to read`);
                    if ("straddled" in m) {
                        straddled.add(`view "${v.id}", beat "${beats[i].id}": the clock moved on, or the view left the window, within ${APART} s of the landing`);
                        return true;
                    }
                    const beat = beats[i].id;
                    for (const l of m.looks)
                        ctx.pictures.note(v.id, "reduced-collapse", `after beat "${beat}" landed under reduced motion`, l);
                    if (m.compared === 0 && m.looks.every((l) => l.holes === 0)) {
                        // Nothing of it shows, so there is no colour that could move. A view that shows nothing at all is the gate's to say (`Pictures`).
                        untested.push(`view "${v.id}", beat "${beat}": its picture is empty once the beat has landed`);
                        return true;
                    }
                    compared = true;
                    if (!(m.max <= TOLERANCE)) {
                        failures.push(`reduced-collapse: under reduced motion view "${v.id}" changed colour by ${(m.max * 255).toFixed(1)}/255 at (${m.x}, ${m.y}) over ${APART} s after beat "${beat}" landed (${m.n} pixels moved); only opacity may change`);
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
                            const now = await viewOf(h, v.id);
                            if (!pictured(now))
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
        return { failures, tested, untested: [...untested, ...straddled] };
    },
};
