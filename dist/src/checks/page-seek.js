import { FRAME_WAIT_MS, NoFrameError, exercised, loadLog, reach, readState } from "./check.js";
import { filmMoments, inOrder, noMoments, seekMoments, thinned } from "./seek-twice.js";
/**
 * What the page shows, as one string per element: its tag, id and class, its `style` attribute, its `data-*` values and its own text. The computed
 * opacity, transform and visibility are added only for the elements the stage writes to (the bind registry, `__stage.bound()`) and their descendants:
 * a CSS animation or transition the stage does not own runs on its own clock and is left out. The stage's canvas is left out. This is the text of an arrow function, so the same code runs in both pages.
 */
const SNAPSHOT_SRC = `() => {
  const out = [];
  const owned = new Set();
  for (const b of window.__stage.bound()) {
    owned.add(b);
    for (const d of b.querySelectorAll("*")) owned.add(d);
  }
  for (const el of document.body.querySelectorAll("*")) {
    const tag = el.tagName;
    if (tag === "CANVAS" || tag === "SCRIPT" || tag === "STYLE") continue;
    const cs = owned.has(el) ? getComputedStyle(el) : null;
    const own = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => (n.textContent || "").trim()).filter(Boolean).join("|");
    out.push([tag + "#" + el.id + "." + (el.getAttribute("class") || ""), el.getAttribute("style") || "", JSON.stringify({ ...el.dataset }), own, cs ? cs.opacity + "/" + cs.transform + "/" + cs.visibility : ""].join("\\u241f"));
  }
  return out;
}`;
/**
 * True when a seek to page time `t` (seconds) would drop an input of `log` that live play has already heard at `t`: it is later than the start of the
 * seek's last step (`seekPlan`, src/stage/seek.ts). Live play can hear one there: the clock can stand between two whole steps when the gate's hold
 * starts, and a page's own input made then (work that lands while the clock is held) is logged between them. The two runs then saw different inputs, so
 * live play's content at `t` is no answer to compare with; the next frame's is. Text of a function, since it runs in the page.
 */
export const UNFED_SRC = `(t, log) => {
  const STEP = 1 / 60, EPS = 1e-9;
  const whole = Math.floor(t / STEP + EPS);
  const start = Math.max(0, t - whole * STEP > EPS ? whole * STEP : (whole - 1) * STEP);
  return log.some((e) => e.t > start + EPS);
}`;
/**
 * The latest quarter point of a hand-off live play goes to, ms. Live play runs in real time, so a film of 46 s would add 35 s and more to every run. The
 * quarter points past this are printed as untested. No measure behind it: long enough for a cut between two scenes, too short for a film.
 */
const LIVE_PLAY_MS = 5_000;
/**
 * How far past its moment a snapshot stands at least, ms. The moments are the middle and the end of a beat, where a page changes its text ("shown" from
 * half on). Live play and a seek add up their steps in another order, so on the moment itself one can be a rounding short of it and the other not.
 */
const PAST_MS = 1;
/** How many frames in a row a snapshot waits for such an input to pass. A page that makes one on every frame is compared all the same. */
const UNFED_FRAMES = 30;
/**
 * Runs one phase of the check on page `h`. A stall there (`NoFrameError`) is thrown again naming the page and the phase, with the page clock and
 * the pending work then (`Stage.pending`), so a "no frame" failure says where it stopped. The read waits 5 s at most.
 */
async function phase(h, name, work) {
    try {
        return await work();
    }
    catch (e) {
        if (!(e instanceof NoFrameError))
            throw e;
        const read = h.page.evaluate(() => {
            const s = window.__stage?.state();
            return s ? { t: s.t, labels: s.pending?.labels ?? [], late: s.pending?.late ?? [] } : null;
        });
        const s = await Promise.race([read.catch(() => null), new Promise((r) => setTimeout(() => r(null), 5_000))]);
        const held = s
            ? `page clock ${s.t.toFixed(2)} s, pending ${s.labels.length > 0 ? s.labels.map((l) => `"${l}"`).join(", ") : "nothing"}${s.late.length > 0 ? `, late ${s.late.map((l) => `"${l}"`).join(", ")}` : ""}`
            : "the page did not answer in 5 s";
        throw new NoFrameError(`${name}; ${held}`);
    }
}
/** src: `test/pages/seek.test.ts` `page-seek` ("less than 1e-6" on the caption's opacity). Two runs add the same steps in a different order, so floats differ in the last digits. */
const NUMBER_TOLERANCE = 1e-6;
const NUM = /-?\d+(?:\.\d+)?(?:e-?\d+)?/g;
/** True when two element strings are the same text and their numbers are within `NUMBER_TOLERANCE` (relative above 1). */
function sameContent(a, b) {
    if (a === b)
        return true;
    const sa = a.split(NUM);
    const sb = b.split(NUM);
    if (sa.length !== sb.length || sa.some((x, i) => x !== sb[i]))
        return false;
    const na = a.match(NUM) ?? [];
    const nb = b.match(NUM) ?? [];
    return na.every((x, i) => Math.abs(Number(x) - Number(nb[i])) <= NUMBER_TOLERANCE * Math.max(1, Math.abs(Number(x))));
}
/**
 * Passes when the page's content after `seek(ms)` equals its content after live play to the same page time, at the midpoint and the end of every
 * beat the cue sheets play on their own, and at the quarter points of each hand-off that runs from load, up to `LIVE_PLAY_MS`. One live page is played
 * once, and a snapshot is taken at the first frame past each moment (`PAST_MS`), plus one at the first frame; a frame whose last inputs a seek would drop is
 * passed over for the next (`UNFED_SRC`). A fresh page then seeks to each snapshot's own page time. The content is read by `SNAPSHOT_SRC`. Content that
 * is the same in every live snapshot means nothing on the page follows the clock, so the check is `n/a`.
 *
 * With `--log`, the live page first reaches what the log needs (`reach`), then plays the log through the `feed` hook, each event at its own time
 * after the loop's first frame, and the moments move by the same offset. A snapshot is taken before that frame's events are fed (a seek drops an
 * event logged at its last step). The fresh page then seeks with the live page's own log, so both runs saw the same inputs at the same times.
 *
 * It fails on the first element that differs. With `--all` (`GateCtx.all`, a diagnostic) it goes on and fails with every differing element at
 * every moment, one line each, in moment order. A stall names its page and phase (`phase`).
 */
export const check = {
    name: "page-seek",
    subject: "view",
    async run(ctx) {
        let moments;
        try {
            moments = await seekMoments(ctx);
        }
        catch (e) {
            // The page that finds the moments (it loads the log and seeks to its end) is closed by now: only its phase can be named.
            if (e instanceof NoFrameError)
                throw new NoFrameError("the first page, finding the moments: it loads the log and seeks to its end");
            throw e;
        }
        const film = await filmMoments(ctx);
        moments = inOrder([...moments, ...film.filter((ms) => ms <= LIVE_PLAY_MS)]);
        const far = film.filter((ms) => ms > LIVE_PLAY_MS);
        if (moments.length === 0)
            return noMoments(ctx);
        const live = await ctx.open();
        let lives;
        let liveLog = null;
        try {
            // Live play waits under the seek's own rule (as playLog's pages do): while work is pending (a lazy section, a desk's load), the page clock
            // holds, so the work lands at the same page time in both runs.
            await live.stage("hold", true);
            const log = ctx.log;
            if (log)
                await phase(live, "the live page, reaching what the log needs", () => reach(live, log));
            const r = await live.page.evaluate(({ src, unfedSrc, moments, past, limit, feed, unfedFrames }) => new Promise((resolve) => {
                const w = window;
                const raf = w.__stageOriginals?.requestAnimationFrame ?? requestAnimationFrame.bind(window);
                const snap = new Function("return " + src)();
                const unfed = new Function("return " + unfedSrc)();
                let waited = 0;
                const out = [];
                let last = w.__stage.state().t;
                let lastAt = performance.now();
                // With a log, the moments and the events count from the loop's first frame; without one, from the page's start.
                let t0 = feed ? null : 0;
                let next = 0;
                const tick = () => {
                    const s = w.__stage.state();
                    // A clock held for pending work (the hold above) is not stalled, as in `waitFrames`: a heavy page's build held a logged
                    // live page past 15 s. The gate's bound and the barrier's own limit (`late`) still end a wait that never settles.
                    if ((s.pending?.count ?? 0) > 0)
                        lastAt = performance.now();
                    if (s.t !== last) {
                        last = s.t;
                        lastAt = performance.now();
                        if (t0 === null)
                            t0 = s.t;
                        const base = t0;
                        const targets = [base * 1000, ...moments.map((m) => base * 1000 + m + past)];
                        // The stage's frame has run before this callback, so the content and `t` are of one frame.
                        const due = () => out.length < targets.length && s.t * 1000 >= targets[out.length];
                        if (due() && waited < unfedFrames && unfed(s.t, w.__stage.log()))
                            waited++;
                        else {
                            waited = 0;
                            while (due())
                                out.push({ t: s.t, snap: snap() });
                        }
                        if (out.length >= targets.length)
                            return resolve({ out, timedOut: false });
                        if (feed)
                            while (next < feed.length && base + feed[next].t <= s.t)
                                w.__stage.feed([feed[next++]]);
                    }
                    if (performance.now() - lastAt > limit)
                        return resolve({ out, timedOut: true });
                    raf(tick);
                };
                raf(tick);
            }), { src: SNAPSHOT_SRC, unfedSrc: UNFED_SRC, unfedFrames: UNFED_FRAMES, moments, past: PAST_MS, limit: FRAME_WAIT_MS, feed: ctx.log ? [...ctx.log].sort((a, b) => a.t - b.t) : null });
            if (r.timedOut) {
                await phase(live, `the live page, playing to moment ${r.out.length + 1} of ${moments.length + 1}`, () => Promise.reject(new NoFrameError()));
            }
            // One frame can be the first after two moments: the page plays on before the check looks, and a frame can be slow. It is compared once.
            lives = r.out.filter((l, i) => l.t !== r.out[i - 1]?.t);
            // The inputs the live run logged (the fed log, and those the page made itself: a section starting when it comes into view), so the seeked
            // page replays the same inputs at the same page times. With the clock held for pending work, a page's own input lands at another page time
            // than in a page that never held.
            liveLog = await live.stage("log");
        }
        finally {
            await live.close();
        }
        const first = JSON.stringify(lives[0]?.snap);
        if (lives.every((l) => JSON.stringify(l.snap) === first))
            return { failures: [], tested: [], na: "no content of the page changes with the clock, so there is nothing to compare" };
        const tested = new Set();
        const failures = [];
        const seeked = await ctx.open();
        try {
            await phase(seeked, "the seeked page, loading the live run's log", () => loadLog(seeked, liveLog));
            for (const l of lives) {
                const got = await seeked.page.evaluate(async ({ src, ms }) => {
                    // A seek held at the pending barrier draws later: read the content only once it has.
                    await window.__stage.seek(ms);
                    return new Function("return " + src)()();
                }, { src: SNAPSHOT_SRC, ms: l.t * 1000 });
                // A view counts as tested only when a seeked page exercised it (it left its start state or ran), not when it is only listed.
                const st = await readState(seeked);
                for (const v of st.views)
                    if (ctx.wants(v.id) && exercised(st, v.id))
                        tested.add(v.id);
                const n = Math.max(got.length, l.snap.length);
                for (let i = 0; i < n; i++) {
                    const a = l.snap[i] ?? "(no element)";
                    const b = got[i] ?? "(no element)";
                    if (!sameContent(a, b)) {
                        const name = a.split("␟")[0];
                        const cut = (s) => s.replaceAll("␟", " | ").slice(0, 160);
                        failures.push(`page-seek: element ${name} differs after seek(${(l.t * 1000).toFixed(0)}) from live play to the same time: live "${cut(a)}", seeked "${cut(b)}"`);
                        if (!ctx.all)
                            return { failures, tested: [...tested] };
                    }
                }
            }
        }
        finally {
            await seeked.close();
        }
        // With --all the run reached every moment, so the views it exercised were tested, failures or not (the gate's `views:` line reads them).
        return { failures, tested: [...tested], untested: [...thinned(ctx), ...(far.length > 0 ? [`the page at ${far.map((ms) => `${ms / 1000} s`).join(", ")}, in a hand-off longer than live play waits for (--seek-ms names one)`] : [])] };
    },
};
