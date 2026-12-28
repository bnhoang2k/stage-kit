import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { check as cueSource } from "./cue-source.js";
import { check as endpointIdentity } from "./endpoint-identity.js";
import { filmFreeze, filmHandback, filmSeam, filmStale } from "./film.js";
import { check as firstFrameSpike } from "./first-frame-spike.js";
import { check as hdrHeadroom } from "./hdr-headroom.js";
import { check as lensFocus } from "./lens-focus.js";
import { check as lensSpeed } from "./lens-speed.js";
import { check as pageSeek } from "./page-seek.js";
import { check as reducedCollapse } from "./reduced-collapse.js";
import { check as reverseMirror } from "./reverse-mirror.js";
import { check as rest } from "./rest.js";
import { check as scrubSymmetry } from "./scrub-symmetry.js";
import { check as noScreenWrites, SCREEN_WRITES_INIT } from "./no-screen-writes.js";
import { check as occluded } from "./occluded.js";
import { check as ownLoop, OWN_LOOP_INIT, scanSource } from "./own-loop.js";
import { check as rendererHygiene } from "./renderer-hygiene.js";
import { check as scheduler } from "./scheduler-check.js";
import { check as seekTwice } from "./seek-twice.js";
import { check as stockDrift } from "./stock-drift.js";
import { check as swim } from "./swim.js";
import { openPage } from "./harness.js";
import { Heard } from "./heard.js";
import { Pictures } from "./pictures.js";
import { replay } from "./replay.js";
import { centre, pictured, viewOf } from "./view-page.js";
import { serve } from "./serve.js";
import { NoFrameError, inputMoments, loaded, note, playLog, readState, waitFrames, walkDown, waitForStage } from "./check.js";
import { walkStills } from "./view-moments.js";
/** The checks the gate runs on a page, in the order they run. */
export const CHECKS = [
    noScreenWrites,
    rendererHygiene,
    occluded,
    swim,
    endpointIdentity,
    reverseMirror,
    seekTwice,
    pageSeek,
    scrubSymmetry,
    hdrHeadroom,
    lensFocus,
    firstFrameSpike,
    stockDrift,
    reducedCollapse,
    scheduler,
    ownLoop,
    cueSource,
    rest,
];
/**
 * The checks that run only when `--checks` names them. They need the machine's real graphics card, so the default run leaves them out. The film
 * checks take minutes and `film-freeze` opens a visible browser window; a page with no `film/` folder answers `n/a` to each (src/checks/film.ts).
 * `lens-speed` times the lens on the card (src/checks/lens-speed.ts).
 */
export const OPT_IN_CHECKS = [filmSeam, filmFreeze, filmHandback, filmStale, lensSpeed];
/** The exempt file: `stage-exempt.json`, `{ file, reason }[]`. */
export const EXEMPT_FILE = "stage-exempt.json";
/**
 * The gate's bound for one check: 15 min. A check that runs past it fails with what the open pages still had pending (`Stage.pending`), and
 * the gate stops there, so no run waits without end. The heaviest measured page is a heavy scroll-driven page: about 64 s of pending work before its first
 * check, so a seek-twice over such a page's log of five moments (eleven pages) needs about 12 min. A hang guard, not a tolerance.
 */
export const CHECK_LIMIT_MS = 15 * 60_000;
/** Thrown in a check still running after the gate's bound passed: the gate closed its pages and opens no more. */
class GateStopped extends Error {
}
/** A usage mistake: a name that is no check, or nothing to run. */
export class GateUsageError extends Error {
}
function readExemptions(dir) {
    const file = path.join(dir, EXEMPT_FILE);
    if (!existsSync(file))
        return [];
    let raw;
    try {
        raw = JSON.parse(readFileSync(file, "utf8"));
    }
    catch (e) {
        throw new GateUsageError(`${file} is not valid JSON: ${e.message}`);
    }
    if (!Array.isArray(raw))
        throw new GateUsageError(`${file} must be a list of { file, reason }`);
    return raw.map((e) => {
        const x = e;
        if (typeof x.file !== "string" || typeof x.reason !== "string" || x.reason.trim() === "") {
            throw new GateUsageError(`${file}: each exemption needs a file and a reason`);
        }
        return { file: x.file, reason: x.reason };
    });
}
/** One line naming what the page took from the kit: the stage's canvas, clock, scheduler and finishing pass, and the views, hand-offs and players bound to it. */
async function describeKit(h) {
    const s = await readState(h);
    const names = (xs) => (xs.length > 0 ? xs.join(", ") : "none");
    const plain = s.views.filter((v) => v.finish === "plain").map((v) => v.id);
    const own = plain.length > 0 ? `; plain finish, no grade and so no stock bands: ${names(plain)}` : "";
    return `kit: the stage (one canvas, one clock, the scheduler and the finishing pass) came from stage-kit; views ${names(s.views.map((v) => v.id))}; hand-offs ${names(s.handoffs.map((x) => x.id))}; page players ${names(s.players.map((p) => p.scene))}${own}`;
}
/**
 * Runs the gate and returns the report. It starts and stops its own server. The browser is the process's one (`openPage` starts it) and outlives the
 * run, so two runs in a process share it: whoever calls this closes it at the end (`closeBrowser`).
 */
export async function runGate(opts) {
    const started = Date.now();
    const names = new Set([...CHECKS.map((c) => c.name), ...OPT_IN_CHECKS.map((c) => c.name)]);
    for (const n of opts.checks ?? [])
        if (!names.has(n))
            throw new GateUsageError(`"${n}" is no check; the checks are ${[...names].join(", ")}`);
    const sources = opts.source === undefined ? [] : typeof opts.source === "string" ? [opts.source] : [...opts.source];
    if (!opts.page && sources.length === 0)
        throw new GateUsageError("give a page to run, or --source <dir> for the static scan");
    const asked = opts.checks;
    if (asked && asked.length === 0)
        throw new GateUsageError("--checks needs at least one check name");
    if (opts.views && opts.views.length === 0)
        throw new GateUsageError("--views needs at least one view name");
    for (const dir of sources)
        if (dir === "" || !statSync(path.resolve(dir), { throwIfNoEntry: false })?.isDirectory())
            throw new GateUsageError(`--source "${dir}" is not a folder`);
    // With no page, only the static half of own-loop can run.
    const wired = (asked ? [...CHECKS, ...OPT_IN_CHECKS] : CHECKS).filter((c) => (asked ? asked.includes(c.name) : true)).filter((c) => opts.page || c.name === "own-loop");
    if (wired.length === 0)
        throw new GateUsageError("none of the checks asked for runs without a page: " + (asked ?? []).join(", "));
    const exemptions = [];
    const pageDir = opts.page ? path.dirname(path.resolve(opts.root, opts.page.split("?")[0] ?? "")) : null;
    if (pageDir)
        exemptions.push(...readExemptions(pageDir));
    const sourceExempt = sources.map((dir) => readExemptions(path.resolve(dir)));
    exemptions.push(...sourceExempt.flat());
    const usedExemptions = new Set();
    const failures = [];
    const warnings = [];
    const na = [];
    const untested = [];
    const ran = [];
    let kit = null;
    const heard = new Heard();
    const pictures = new Pictures();
    /** The checks that really tested something, and why each of the others did not. */
    const measured = new Set();
    const idle = [];
    const limitMs = opts.checkLimitMs ?? CHECK_LIMIT_MS;
    /** The pages open now, so a check past the bound can say what they had pending, and be closed. */
    const live = new Set();
    /** What checks registered with `GateCtx.track` (a browser of their own), closed when a check passes the bound. */
    const tracked = new Set();
    /** Set once a check passed the bound: every later open throws, so the check still running in the background ends. */
    let stopped = false;
    const server = opts.page ? await serve(path.resolve(opts.root), 0, opts.headers ? { headers: opts.headers } : {}) : null;
    try {
        if (opts.page && server) {
            const [file, query = ""] = opts.page.split("?");
            const rel = path.relative(path.resolve(opts.root), path.resolve(opts.root, file)).split(path.sep).join("/");
            if (rel.startsWith("..") || !existsSync(path.resolve(opts.root, file)))
                throw new GateUsageError(`${opts.page} is not a file inside ${opts.root}`);
            const open = async (extra = "", how = {}) => {
                if (stopped)
                    throw new GateStopped("the gate stopped");
                const q = ["stage-test", "headless", query, extra].filter((x) => x !== "").join("&");
                const h = await openPage(`${server.url}/${rel}?${q}`, { ...how, heard, initScripts: [OWN_LOOP_INIT, SCREEN_WRITES_INIT] });
                if (stopped) {
                    await h.close().catch(() => undefined);
                    throw new GateStopped("the gate stopped");
                }
                live.add(h);
                return { ...h, close: () => (live.delete(h), h.close()) };
            };
            /**
             * Runs `work` under the gate's bound. Past it: reads what each open page still has pending, closes the pages, stops the gate (every later
             * open throws) and returns the failure line; the work left running ends on its next page call.
             */
            const bounded = async (name, work, bound = limitMs) => {
                let timer;
                const run = work();
                run.catch(() => undefined);
                const over = new Promise((r) => (timer = setTimeout(() => r("over"), bound)));
                try {
                    const first = await Promise.race([run.then((done) => ({ done })), over]);
                    if (first !== "over")
                        return first;
                }
                finally {
                    clearTimeout(timer);
                }
                stopped = true;
                const held = [];
                for (const h of [...live]) {
                    const read = h.page.evaluate(() => {
                        const s = window.__stage?.state();
                        return s ? { t: s.t, labels: s.pending?.labels ?? [], late: s.pending?.late ?? [] } : null;
                    });
                    const s = await Promise.race([read.catch(() => null), new Promise((r) => setTimeout(() => r(null), 5_000))]);
                    if (s)
                        held.push(`page clock ${s.t.toFixed(2)} s, pending ${s.labels.length > 0 ? s.labels.map((l) => `"${l}"`).join(", ") : "nothing"}${s.late.length > 0 ? `, late ${s.late.map((l) => `"${l}"`).join(", ")}` : ""}`);
                    else
                        held.push("a page that did not answer in 5 s");
                    live.delete(h);
                    // A page in an endless loop may not answer to this either.
                    await Promise.race([h.close().catch(() => undefined), new Promise((r) => setTimeout(r, 5_000))]);
                }
                for (const close of [...tracked]) {
                    tracked.delete(close);
                    await Promise.race([close().catch(() => undefined), new Promise((r) => setTimeout(r, 5_000))]);
                }
                return { over: `${name}: did not finish in ${bound / 1000} s (${bound === limitMs ? "the gate's bound for one check, --check-limit-s" : "the gate's bound for opening the page"}); the gate stopped here. Open pages then: ${held.length > 0 ? held.join("; ") : "none"}` };
            };
            const wants = (id) => !opts.views || opts.views.includes(id);
            const log = opts.log ?? null;
            /** Every view and hand-off a page of this run showed: at load, at a scroll stop, or while the log played. */
            const views = new Set();
            const handoffs = new Set();
            let players = 0;
            /** Whether some wanted view was ever drawn on a page of the walk, of the log's play or of the last glance. */
            let drew = false;
            const met = (s) => {
                for (const v of s.views)
                    if (wants(v.id))
                        views.add(v.id);
                for (const x of s.handoffs)
                    if (wants(x.at))
                        handoffs.add(x.id);
                players = Math.max(players, s.players.length);
                drew ||= s.views.some((v) => wants(v.id) && pictured(v));
            };
            /** What the page shows, as the walk (or, with `--log`, the play of the log) finds it. */
            const found = { views: [], handoffs: [] };
            /** The first page the gate opened, while it still stands at its top: the walk starts there. */
            let first = null;
            let loadState = null;
            let playedOnce;
            /** One page plays the log for every check that asks. With --views it stops once each named view has been exercised, not only listed: a view built at load and held until an input opens it is listed long before it is opened. */
            const played = (events) => (playedOnce ??= (async () => {
                const h = await open();
                try {
                    await waitForStage(h);
                    await waitFrames(h, 3);
                    const named = opts.views;
                    const all = await playLog(h, events, named ? { stop: (seen) => named.every((id) => seen.views.some((o) => o.view.id === id && o.active !== null)) } : {});
                    for (const o of all.views)
                        if (wants(o.view.id))
                            views.add(o.view.id);
                    met(await readState(h));
                    return all;
                }
                finally {
                    await h.close();
                }
            })());
            const stops = async () => {
                if (!log)
                    return [null];
                // Each wanted view's stop is the moment it was first exercised; a view never exercised keeps the moment it was listed. Then the end of the log:
                // what its last inputs do is looked at too, also on a page with no view of its own.
                const at = (await played(log)).views.filter((o) => wants(o.view.id)).map((o) => o.active ?? o.fed);
                return [...new Set([...at, inputMoments(log).length])].sort((a, b) => a - b);
            };
            const openAt = async (stop, extra) => {
                const h = await open(extra);
                try {
                    await waitForStage(h);
                    if (stop === null)
                        await loaded(h);
                    await waitFrames(h, 3);
                    if (stop !== null && log)
                        await playLog(h, log, { upto: stop });
                    return h;
                }
                catch (e) {
                    await h.close();
                    throw e;
                }
            };
            const watches = new Map();
            let walkedOnce;
            /**
             * The run's one walk: from the top of the page to its bottom, then at the quarter points of its hand-offs, on a fresh page for each of `stops()`,
             * with every asked check that watches it looking at each stop.
             */
            const walked = () => (walkedOnce ??= (async () => {
                for (const [page, stop] of (await stops()).entries()) {
                    const h = (stop === null && first) || (await openAt(stop));
                    first = null;
                    try {
                        const look = async (y) => {
                            const state = await readState(h);
                            met(state);
                            if (y !== null && !log)
                                note(found, state, { y, fed: 0 });
                            await pictures.read(h, state.views.filter((v) => wants(v.id) && pictured(v)).map((v) => v.id), "walk", y === null ? "in a hand-off" : `with the page scrolled to ${Math.round(y)} px`);
                            for (const w of watches.values()) {
                                if (w.threw)
                                    continue;
                                try {
                                    await w.watch.visit({ page, state, read: (fn, arg) => h.page.evaluate(fn, arg) });
                                }
                                catch (error) {
                                    w.threw = { error };
                                }
                            }
                        };
                        await walkDown(h, look);
                        // The walk passes a view in its first second. What a long hand-off does later is looked at too. These come last: a still halts the page.
                        if (watches.size > 0)
                            await walkStills(h, wants, () => look(null));
                    }
                    finally {
                        await h.close();
                    }
                }
            })());
            const listed = async () => {
                if (log)
                    return played(log);
                await walked();
                return found;
            };
            /** What check `c` finds: its own run, or its part of the walk. */
            const work = async (c) => {
                const w = watches.get(c.name);
                if (!w)
                    return c.run(ctx);
                await walked();
                if (w.threw)
                    throw w.threw.error;
                return w.watch.found();
            };
            const ctx = {
                track: (close) => (tracked.add(close), () => void tracked.delete(close)),
                url: (extra = "") => `${server.url}/${rel}?${[query, extra].filter((x) => x !== "").join("&")}`,
                heard,
                pictures,
                pageFile: path.resolve(opts.root, file),
                open: async (extra, how) => {
                    const h = await open(extra, how);
                    await waitForStage(h);
                    await waitFrames(h, 3);
                    return h;
                },
                atLoad: async () => loadState,
                listed,
                stops,
                openAt,
                exemptions,
                usedExemptions,
                seekMs: opts.seekMs ?? null,
                views: opts.views ?? null,
                wants,
                asks: (name) => wired.some((c) => c.name === name),
                log,
                all: opts.all === true,
            };
            // Open once to read what the page took from the kit. A page with no stage ends the run here.
            const opened = async () => {
                const h = await open();
                try {
                    await waitForStage(h);
                    // Work that never settles is for a check to name.
                    await loaded(h, { limitMs: Math.min(limitMs, 60_000) });
                    await waitFrames(h, 3);
                    kit = await describeKit(h);
                    loadState = await readState(h);
                    met(loadState);
                    note(found, loadState, { y: null, fed: 0 });
                    first = h;
                }
                catch (e) {
                    await h.close();
                    throw e;
                }
            };
            try {
                // A page that stops answering would hold the gate for ever. More than one check may take: the stage gets its 15 s and the page's work that time.
                const r = await bounded("page", opened, limitMs + 30_000);
                if ("over" in r) {
                    kit = null;
                    failures.push(r.over);
                }
            }
            catch (e) {
                failures.push(`page: ${opts.page} has no stage after 15 s (${String(e.message).split("\n")[0]}); call createStage and load the page with ?stage-test`);
            }
            if (kit !== null) {
                for (const c of wired)
                    if ("watch" in c)
                        watches.set(c.name, { watch: c.watch(ctx) });
                // The walk goes first, on the page that is open already, when anything of the run will read it. With a log each walk page plays it, so none is
                // open yet. A walk that throws is each reader's to report, in its own words; one that passes the bound stops the gate, in the name of the first.
                const reader = wired.find((c) => "watch" in c || c.lists)?.name ?? (opts.views ? "views" : views.size === 0 && players === 0 ? "page" : null);
                let walkOver = null;
                if (!log && reader !== null) {
                    const r = await bounded(reader, walked).catch(() => null);
                    if (r && "over" in r)
                        walkOver = r.over;
                }
                await first?.close();
                first = null;
                /** What each check that tests views one by one found, by check. */
                const tested = new Map();
                const subjects = [];
                for (const c of wired) {
                    if (stopped && c.name === reader && walkOver !== null) {
                        ran.push(c.name);
                        failures.push(walkOver);
                        continue;
                    }
                    if (stopped) {
                        failures.push(`${c.name}: not run: the gate stopped when a check passed its bound`);
                        continue;
                    }
                    ran.push(c.name);
                    let f;
                    try {
                        const r = await bounded(c.name, () => work(c));
                        f = "done" in r ? r.done : { failures: [r.over] };
                    }
                    catch (e) {
                        f = { failures: [e instanceof NoFrameError ? `${c.name}: ${e.message}` : `${c.name}: could not run: ${String(e.message).split("\n")[0]}`] };
                    }
                    failures.push(...f.failures);
                    warnings.push(...(f.warnings ?? []));
                    if (f.na !== undefined)
                        na.push(`n/a: ${c.name}: ${f.na}`);
                    for (const u of f.untested ?? [])
                        untested.push(`untested: ${c.name}: ${u}`);
                    if (c.subject === "page" ? f.na === undefined : "tested" in f && f.tested.length > 0)
                        measured.add(c.name);
                    else
                        idle.push(`${c.name} (${f.na ?? (c.subject === "handoff" ? "it tested no hand-off" : "it tested no view")})`);
                    if (c.subject === "page")
                        continue;
                    // A check that could not run tested nothing.
                    const sf = { ...f, tested: "tested" in f ? f.tested : [] };
                    subjects.push({ c, f: sf });
                    if (c.subject === "view")
                        tested.set(c.name, sf.tested);
                }
                // What the page showed and a check compared nothing of. Read once every check has run, so a view only the walk met counts too. A check
                // that failed may have stopped at its first fault, and its failure already says so.
                for (const { c, f } of subjects) {
                    if (f.failures.length > 0 || (f.na !== undefined && !f.none))
                        continue;
                    for (const id of c.subject === "view" ? views : handoffs) {
                        if (!f.tested.includes(id) && !(f.none && id in f.none))
                            untested.push(`untested: ${c.name}: ${c.subject === "view" ? "view" : "hand-off"} "${id}"`);
                    }
                }
                // A page that shows no view and plays no sheet gives every check nothing to look at. Under --views the lines below say it by name.
                if (walkOver !== null && reader === "page")
                    failures.push(walkOver);
                // Checks that ask nothing of the walk (`swim`, `rest`), and with a log those that only list, would pass a page that draws nothing. So a run that
                // has found no fault looks once at each view that nothing has looked at. The film checks look at the film alone.
                const glance = async () => {
                    const h = await openAt(log ? ((await stops()).at(-1) ?? null) : null);
                    try {
                        met(await readState(h));
                        for (const id of [...views].filter((v) => !pictures.has(v))) {
                            if (!pictured(await viewOf(h, id))) {
                                await centre(h, id);
                                await waitFrames(h, 3);
                            }
                            const state = await readState(h);
                            met(state);
                            if (pictured(state.views.find((v) => v.id === id)))
                                await pictures.read(h, [id], "glance", "in the middle of the window");
                        }
                    }
                    finally {
                        await h.close();
                    }
                };
                const looks = !stopped && failures.length === 0 && walkedOnce === undefined && wired.some((c) => CHECKS.includes(c)) && (views.size === 0 || [...views].some((v) => !pictures.has(v)));
                if (looks) {
                    const r = await bounded("page", glance).catch((e) => void failures.push(`page: could not look at its views: ${String(e.message).split("\n")[0]}`));
                    if (r && "over" in r)
                        failures.push(r.over);
                }
                // A view that was empty in every picture gets one more look, all through its sheet: what flies through between two stops shows there.
                const blank = stopped ? [] : pictures.empty();
                if (blank.length > 0) {
                    const r = await bounded("page", async () => {
                        const places = (await listed()).views;
                        for (const id of blank) {
                            const place = places.find((o) => o.view.id === id);
                            if (place)
                                await replay(ctx, place);
                        }
                    }).catch((e) => void failures.push(`page: could not look again at ${blank.map((id) => `"${id}"`).join(", ")}, which showed nothing: ${String(e.message).split("\n")[0]}`));
                    if (r && "over" in r)
                        failures.push(r.over);
                }
                // Views that a hold, or a box with no size, kept from ever being drawn: the checks of the page's code ran, and nobody saw a picture.
                if (!stopped && (looks || walkedOnce !== undefined) && views.size > 0 && !drew && failures.length === 0)
                    failures.push(`page: no view was ever drawn (${[...views].map((id) => `"${id}"`).join(", ")}), so nothing was measured of a picture; a page that opens its views on an input needs --log`);
                if (!opts.views && !stopped && views.size === 0 && players === 0)
                    failures.push(`page: no view and no page player appeared ${log ? "at load or while the --log played" : "at load or on a walk; a page that opens its views on an input needs --log"}, so the checks tested nothing`);
                // A view named by --views that never shows up would leave every per-view check with nothing to test, and the run would pass: a named view
                // that neither the walk nor the log (`listed`) brought up is a failure.
                if (opts.views && walkOver !== null && reader === "views")
                    failures.push(walkOver);
                if (opts.views && !stopped) {
                    const seen = new Set();
                    try {
                        const r = await bounded("views", listed);
                        if ("over" in r)
                            failures.push(r.over);
                        else
                            for (const o of r.done.views)
                                seen.add(o.view.id);
                    }
                    catch (e) {
                        failures.push(`views: could not ${log ? "play the log" : "walk the page"} to find the views --views names (${String(e.message).split("\n")[0]})`);
                    }
                    for (const id of stopped ? [] : opts.views) {
                        if (!seen.has(id))
                            failures.push(`views: --views names "${id}", but no view "${id}" appeared ${log ? "while the --log played" : "on a walk from top to bottom"}, so the per-view checks tested nothing for it`);
                        // A view that appears on the walk can still be one no check tested: mounted only when its section is reached, or held until a click
                        // opens it. Every asked check that tests views one by one must not have left it out.
                        else if (tested.size > 0 && ![...tested.values()].some((ids) => ids.includes(id))) {
                            failures.push(`views: --views names "${id}", but no asked check tested it (${[...tested.keys()].join(", ")} each reported n/a or never listed it); pass --log with a recorded input log that reaches and opens it`);
                        }
                    }
                }
            }
        }
        if (sources.length > 0 && (asked ? asked.includes("own-loop") : true)) {
            if (!ran.includes("own-loop"))
                ran.push("own-loop");
            // one folder: paths relative to it, as before; several: each path starts with its folder as named, so two folders' scene.js stay apart
            sources.forEach((dir, k) => failures.push(...scanSource(path.resolve(dir), sourceExempt[k], sources.length > 1 ? dir.replace(/\/+$/, "") + "/" : "", usedExemptions).failures));
            measured.add("own-loop");
        }
        failures.push(...pictures.failures(), ...heard.failures);
        warnings.push(...heard.warnings);
        untested.push(...pictures.untested().map((u) => `untested: page: ${u}`));
        if (failures.length === 0 && measured.size === 0)
            failures.push(`page: nothing was measured: ${idle.join("; ")}`);
        // An exemption nothing needed is a hole left open. Known only once both halves that could need it have run to their end.
        if (ran.includes("own-loop") && !stopped && !failures.some((l) => l.startsWith("own-loop: could not run"))) {
            for (const e of exemptions)
                if (!usedExemptions.has(e))
                    warnings.push(`own-loop: the exemption for ${e.file} let nothing through; take it off ${EXEMPT_FILE}`);
        }
    }
    finally {
        // A page still open is one whose check threw before it had it in hand. The browser stays, so it would draw on under the next run.
        for (const h of live)
            await h.close().catch(() => undefined);
        await server?.close();
    }
    const exempt = exemptions.map((e) => `exempt: ${e.file}: ${e.reason}`);
    return { ok: failures.length === 0, seconds: (Date.now() - started) / 1000, ran, failures, warnings: warnings.map((w) => `warning: ${w}`), na, untested, exempt, kit };
}
/** The lines the command prints: the verdict, each failure (first word is the check), then warnings, untested subjects, n/a checks, exemptions and the kit line. */
export function formatReport(r) {
    const head = r.ok ? `passed (${r.seconds.toFixed(1)} s, ${r.ran.length} checks${r.na.length > 0 ? `, ${r.na.length} n/a` : ""}${r.untested.length > 0 ? `, ${r.untested.length} untested` : ""})` : `failed: ${r.failures.length}`;
    return [head, ...r.failures, ...r.warnings, ...r.untested, ...r.na, ...r.exempt, ...(r.kit ? [r.kit] : [])];
}
