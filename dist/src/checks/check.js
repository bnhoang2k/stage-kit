/** src: the gate's own bound for a page to show its stage (`waitForStage` in `gate.ts`): 15 s. Every frame wait uses the same bound. */
export const FRAME_WAIT_MS = 15_000;
/** Thrown when the stage draws no frame within `FRAME_WAIT_MS`. `where`, when given, says which page and phase stalled and what it had then. */
export class NoFrameError extends Error {
    constructor(where) {
        super(`the stage drew no frame for 15 s${where ? ` (${where})` : ""}`);
    }
}
/**
 * Waits for `n` new stage frames, counted by the page clock `t` moving. It asks the loop through the original `requestAnimationFrame`, so no
 * gate wrapper sees it. It throws `NoFrameError` when the clock has not moved for `FRAME_WAIT_MS` with no work pending (`Stage.pending`: a
 * clock held by the pending barrier is not stalled).
 */
export async function waitFrames(h, n) {
    const ok = await h.page.evaluate(({ count, limit }) => new Promise((resolve) => {
        const w = window;
        const raf = w.__stageOriginals?.requestAnimationFrame ?? requestAnimationFrame.bind(window);
        let last = w.__stage.state().t;
        let seen = 0;
        let lastAt = performance.now();
        const tick = () => {
            const s = w.__stage.state();
            if (s.t !== last || (s.pending?.count ?? 0) > 0)
                lastAt = performance.now();
            if (s.t !== last) {
                last = s.t;
                seen++;
            }
            if (seen >= count)
                resolve(true);
            else if (performance.now() - lastAt > limit)
                resolve(false);
            else
                raf(tick);
        };
        raf(tick);
    }), { count: n, limit: FRAME_WAIT_MS });
    if (!ok)
        throw new NoFrameError();
}
export const readState = (h) => h.stage("state");
/**
 * True when view `id` was exercised in state `s`: it left its start state (a beat past 0 or a cue with progress) or its scene ran in the last frame.
 * A view that is only listed (mounted at load, held until a click) is not exercised, so a check that compared it compared nothing of it.
 */
export function exercised(s, id) {
    const v = s.views.find((x) => x.id === id);
    return !!v && (v.beat > 0 || v.p.some((x) => x > 0) || s.scheduler.ran.includes(id));
}
/** Waits for `n` stage frames (with the bound of `waitFrames`). */
export const frames = waitFrames;
/**
 * Scrolls view `id` to the middle of the window and waits for three frames, so the stage has the view drawn and its target current. Throws when the
 * view is not drawn after that (the check cannot read what was never rendered).
 */
export async function showView(h, id) {
    await h.page.evaluate((at) => window.__stage.element(at)?.scrollIntoView({ block: "center", inline: "center", behavior: "instant" }), id);
    await waitFrames(h, 3);
    const v = (await readState(h)).views.find((x) => x.id === id);
    if (!v?.drawn)
        throw new Error(`view "${id}" is not drawn after scrolling to it`);
}
/** The views a page lists now, by id. */
const viewIds = async (h) => (await readState(h)).views.map((v) => v.id).join(",");
/**
 * Scrolls the page to `y` at once, as a seek replays a scroll (stage.ts, behavior "instant"). A plain `scrollTo(0, y)` follows the page's
 * `scroll-behavior: smooth` (a page's html may set it): the scroll then animates on the wall clock through every place between, and a section on
 * the way that starts something when it is in view (a heavy scroll-driven section) does so in one fresh page and not in the next.
 */
export const scrollAt = (h, y) => h.page.evaluate((to) => scrollTo({ top: to, behavior: "instant" }), y);
/**
 * Scrolls the page to each scroll position `log` holds, in order, so the views and flag listeners a page mounts only when their section is reached
 * exist before a seek or a feed (a seek replays a scroll synchronously, and a page that mounts on reach answers later). At each stop it waits three
 * frames at a time until the list of views is the same twice running, then three more for the listeners. It ends at the log's last scroll
 * position: what a page decides from where it is scrolled (an actor turned on by an IntersectionObserver) answers only between frames, so it stays
 * as it is through a synchronous seek, and it should be what the viewer saw at the end of the log, not the top of the page. A log with no scroll
 * changes nothing. Each scroll lands at once (`scrollAt`), as a seek's does.
 */
export async function reach(h, log) {
    const ys = [];
    for (const e of log)
        if ("kind" in e && e.kind === "scroll" && !ys.includes(e.y))
            ys.push(e.y);
    if (ys.length === 0)
        return;
    for (const y of ys) {
        await scrollAt(h, y);
        await settle(h);
    }
    const lastY = [...log].sort((a, b) => a.t - b.t).filter((e) => "kind" in e && e.kind === "scroll").pop();
    await scrollAt(h, lastY.y);
    await waitFrames(h, 3);
}
/**
 * Waits three frames at a time until the list of views is the same twice running and no work is pending (`Stage.pending`: a lazy section
 * still loading), then three more (for the listeners a new view brings).
 */
async function settle(h) {
    let before = await viewIds(h);
    for (;;) {
        await waitFrames(h, 3);
        const now = await viewIds(h);
        if (now === before && (await readState(h)).pending.count === 0)
            break;
        before = now;
    }
    await waitFrames(h, 3);
}
/**
 * The log's events other than scrolls and stalls, in time order, grouped by time: the viewer's input moments. Events at one time are one moment
 * (an open that also clears another value), so they are fed together. The scrolls are `reach`'s; a stall ("gap") measured the recorded run's
 * frames, and the live page logs its own.
 */
export function inputMoments(log) {
    const out = [];
    for (const e of [...log].sort((a, b) => a.t - b.t)) {
        if ("kind" in e && (e.kind === "scroll" || e.kind === "gap"))
            continue;
        const last = out[out.length - 1];
        if (last && last.t === e.t)
            last.events.push(e);
        else
            out.push({ t: e.t, events: [e] });
    }
    return out;
}
/**
 * Lets the live page run until its clock reads `t` seconds (at once when it is past it) and returns the views first listed meanwhile, as their state
 * then: a view that a page builds after an input (an engine loaded on open) is listed some frames later, maybe not at the end. `active`: the views
 * not in `wasActive` that were exercised (`exercised`, read in the page) on some frame meanwhile. Throws `NoFrameError` when the clock stops for
 * `FRAME_WAIT_MS`.
 */
async function playUntil(h, t, known, wasActive) {
    const out = await h.page.evaluate(({ t, known, wasActive, limit }) => new Promise((resolve) => {
        const w = window;
        const raf = w.__stageOriginals?.requestAnimationFrame ?? requestAnimationFrame.bind(window);
        const have = new Set(known);
        const views = [];
        // `exercised` in check.ts, read on every frame: a view may be exercised only while the page runs between two inputs.
        const on = new Set(wasActive);
        const active = [];
        let last = -1;
        let lastAt = performance.now();
        const tick = () => {
            const s = w.__stage.state();
            // A clock the pending barrier holds is not stalled.
            if ((s.pending?.count ?? 0) > 0)
                lastAt = performance.now();
            if (s.t !== last) {
                last = s.t;
                lastAt = performance.now();
                for (const v of s.views) {
                    if (!on.has(v.id) && (v.beat > 0 || v.p.some((x) => x > 0) || s.scheduler.ran.includes(v.id))) {
                        on.add(v.id);
                        active.push(v.id);
                    }
                    if (have.has(v.id))
                        continue;
                    have.add(v.id);
                    views.push(JSON.parse(JSON.stringify(v)));
                }
            }
            if (s.t >= t)
                return resolve({ views, active, stalled: false });
            if (performance.now() - lastAt > limit)
                return resolve({ views, active, stalled: true });
            raf(tick);
        };
        tick();
    }), { t, known: [...known], wasActive: [...wasActive], limit: FRAME_WAIT_MS });
    if (out.stalled)
        throw new NoFrameError();
    return { views: out.views, active: out.active };
}
/**
 * Plays `log` into the live page at the log's own pace: `reach` (its scrolls), then each input moment (`inputMoments`) fed through the `feed` hook
 * when the page clock reaches the moment's logged time, as the viewer gave it. After each moment the page runs on until the next one's time, or,
 * after the last, until its list of views settles; then `after(fed)` runs (true stops the play). `upto` stops after that many moments, with the page
 * run on to the next moment's time: the page as the viewer had it just before their next input. Returns each view listed along the way, first seen,
 * with the moment it was first exercised (`Opened`). `stop` ends the play early once it answers true for what has been seen.
 *
 * The live counterpart of `loadLog` plus a seek: a seek halts the live loop for good, so a check that scrolls or samples live frames plays the log this way.
 * It turns the stage's `hold` hook on first: while work is pending (`Stage.pending`: a floor built after its open, a lazy section), the page
 * clock holds, so the work lands at the logged moment of the input that started it, as in a seek, and the log's gaps play with it done.
 */
export async function playLog(h, log, opts = {}) {
    const seen = new Map();
    // A view is listed (`views`) on the frame it is first exercised (`active`) or earlier, so every active id is in `seen` by then.
    const note = (views, active, fed) => {
        for (const v of views)
            if (!seen.has(v.id))
                seen.set(v.id, { view: v, fed, active: null });
        for (const id of active) {
            const o = seen.get(id);
            if (o)
                o.active ??= fed;
        }
    };
    const activeIds = () => [...seen.values()].filter((o) => o.active !== null).map((o) => o.view.id);
    const now = async (fed) => {
        const s = await readState(h);
        note(s.views, s.views.filter((v) => exercised(s, v.id)).map((v) => v.id), fed);
    };
    const until = async (t, fed) => {
        const r = await playUntil(h, t, [...seen.keys()], activeIds());
        note(r.views, r.active, fed);
    };
    await h.stage("hold", true);
    await reach(h, log);
    await now(0);
    const moments = inputMoments(log);
    const upto = Math.min(opts.upto ?? moments.length, moments.length);
    for (let fed = 0; fed < upto;) {
        await until(moments[fed].t, fed);
        if (opts.stop?.(seen))
            break;
        await h.stage("feed", moments[fed].events);
        fed++;
        const next = moments[fed];
        if (next)
            await until(next.t, fed);
        else {
            await settle(h);
            await now(fed);
        }
        if (opts.after && (await opts.after(fed)) === true)
            break;
        if (opts.stop?.(seen))
            break;
    }
    return seen;
}
/** Makes what `log` needs (`reach`), then loads it with the `input(events)` hook, so the next `seek(ms)` replays it. No log, nothing done. */
export async function loadLog(h, log) {
    if (!log)
        return;
    await reach(h, log);
    await h.stage("input", log);
}
/**
 * Makes the window as tall as the page, so every view is in it at scroll 0. A seek scrolls to the top, and a view below the window is held there
 * (its target stale), so a check that reads targets after a seek needs this. Waits three frames.
 */
export async function tallWindow(h) {
    const height = await h.page.evaluate(() => document.documentElement.scrollHeight);
    await h.page.setViewportSize({ width: h.page.viewportSize()?.width ?? 1280, height });
    await waitFrames(h, 3);
}
