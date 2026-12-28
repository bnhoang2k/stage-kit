import { reach, readState, waitFrames, walkDown } from "./check.js";
/**
 * True when the view's target holds a picture of the last frame: the scheduler let its scene update, and there is a target to draw into. `drawn` says
 * less, only that the box is in the drawn band: a view that a hold or a heavier neighbour keeps from updating is `drawn` too, with an old picture in
 * its target or none.
 */
export const pictured = (v) => v !== undefined && v.mode === "update" && v.target !== null;
/** The `untested` phrase for a view with no picture to judge, in scheduler mode `mode` ("gone": the page has no such view). */
export const unpictured = (id, mode = "gone") => `view "${id}" was not drawn (mode ${mode})`;
/** The view `id` of the page's state now. */
export const viewOf = async (h, id) => (await readState(h)).views.find((v) => v.id === id);
/** Scrolls view `id` to the middle of the window, at once. One that stands there stays. */
export const centre = (h, id) => h.page.evaluate((at) => window.__stage.element(at)?.scrollIntoView({ block: "center", inline: "center", behavior: "instant" }), id);
/**
 * Opens a page and brings it to view `id`, found at `place`: the walk's own way down for one the page makes only when it is scrolled to, or the log
 * played to the input that brought it. The view is then in the middle of the window with three frames drawn, or, with a log, where the viewer had it if
 * it is drawn there. `view` is its state then; whether it has a picture is for the caller to ask (`pictured`).
 * `open`: opens the page, for a check that changes something on it before the first view shows.
 */
export async function openAtView(ctx, id, place, open = () => ctx.openAt(place.fed > 0 ? place.fed : null)) {
    const h = await open();
    try {
        if (place.y !== null)
            await walkDown(h, async () => undefined, place.y);
        if (place.fed === 0 || !pictured(await viewOf(h, id))) {
            await centre(h, id);
            await waitFrames(h, 3);
        }
        return { h, view: await viewOf(h, id) };
    }
    catch (e) {
        await h.close();
        throw e;
    }
}
const scroll = (e) => "kind" in e && e.kind === "scroll";
/** The scroll position with view `id` in the middle of the window, or null when the page has no such view. */
const middleOf = (h, id) => h.page.evaluate((at) => {
    const r = window.__stage.element(at)?.getBoundingClientRect();
    return r ? Math.max(0, r.top + scrollY + r.height / 2 - innerHeight / 2) : null;
}, id);
/**
 * Opens a page to seek, with every view of `places` on it: brought there live as a viewer would (`openAtView`), the last one last, or with a log by its
 * scrolls (`reach`), for each seek replays the rest of the log.
 */
export async function openToSeek(ctx, places) {
    const { log } = ctx;
    const last = places.reduce((a, b) => ((b.y ?? 0) >= (a.y ?? 0) ? b : a));
    const h = log ? await ctx.openAt(null) : (await openAtView(ctx, last.view.id, last)).h;
    try {
        if (log)
            await reach(h, log);
        const start = await readState(h);
        // What the page set of its own on the way (a section that opens once it is reached) is part of how the view stands, so each seek starts with it.
        // Read before the first seek, which clears the page's log.
        const own = log ? [] : (await h.stage("log")).filter((e) => "kind" in e && (e.kind === "flag" || e.kind === "value")).map((e) => ({ ...e, t: 0 }));
        /** Views the log leaves out of sight, each with the inputs that show it. */
        const aside = new Map();
        const input = async (id) => {
            if (log)
                return aside.get(id) ?? log;
            return [{ t: 0, kind: "scroll", y: (await middleOf(h, id)) ?? 0 }, ...own];
        };
        const go = async (events, ms) => {
            await h.stage("input", events);
            // A seek held at the pending barrier draws later: the state is read once it has.
            await h.stage("seek", ms);
            return readState(h);
        };
        const seek = async (id, ms) => {
            const s = await go(await input(id), ms);
            if (!log || aside.has(id) || pictured(s.views.find((v) => v.id === id)))
                return s;
            const y = await middleOf(h, id);
            if (y === null)
                return s;
            aside.set(id, [{ t: 0, kind: "scroll", y }, ...log.filter((e) => !scroll(e))]);
            return go(aside.get(id), ms);
        };
        return { h, start, input, seek };
    }
    catch (e) {
        await h.close();
        throw e;
    }
}
