import { STEP } from "../clock/page-clock.js";
/** A step shorter than this is rounding noise, not a step (seconds). */
const EPS = 1e-9;
/** The page-clock time an event was logged at. */
const timeOf = (e) => e.t;
/**
 * Replays the page from 0 to `ms` in whole 1/60 s steps and one shorter step for the remainder (motion-kit's fixed-clock
 * contract). Each logged event is fed before the first step that starts at or after its time, which is when the live
 * loop saw it. An event later than the start of the last step is dropped, as the live frame ending there had not seen it.
 * Nothing draws until the last step. The result is a pure function of `ms` and `log` when every scene either keeps no state outside
 * the clocks or implements `SceneInstance.reset`, which the host calls in `reset()`. A scene with live state and no `reset` is pure
 * only on a fresh page.
 *
 * The pending barrier: before each step, both before and after that moment's events are fed, the replay asks `host.held()`. While async
 * work is pending, the page clock holds at that moment until the work settles, so work a logged input starts (an engine load, an async
 * `create`) lands at the same page-clock moment in every seek, however long it takes on the wall clock. With nothing pending the whole
 * seek runs in one task and returns undefined; once it holds, it returns a promise that settles when the seek has drawn (or was overtaken).
 *
 * `from` (a step stepping, `gridSteps`): the page already stands after `from` whole steps of this same plan, so the replay skips the reset
 * and the events fed before step `from`, and runs the steps from `from` on. The result is the one a replay from 0 gives, step for step.
 * It throws a RangeError when the plan has fewer than `from` steps (a time behind the page).
 */
export function seek(host, ms, log = [], from) {
    const plan = seekPlan(ms, log);
    const { count, fed } = plan;
    if (from !== undefined && count < from)
        throw new RangeError(`seek: ${ms} ms is behind the ${from} steps the page has run`);
    if (from === undefined)
        host.reset();
    let next = 0;
    let i = from ?? 0;
    while (next < fed.length && fed[next].step < i)
        next++;
    // Where step i stands: 0 = hold before its events, 1 = feed them, 2 = hold after them, 3 = step.
    let at = 0;
    const run = () => {
        // A seek to 0 still draws once: one step with no time in it.
        while (i < count) {
            if (at === 0 || at === 2) {
                at++;
                const wait = host.held?.() ?? null;
                if (wait)
                    return Promise.resolve(wait).then((go) => (go ? run() : undefined));
                continue;
            }
            if (at === 1) {
                while (next < fed.length && fed[next].step === i)
                    host.deliver(fed[next++].e);
                at = 2;
                continue;
            }
            host.step(plan.dt(i), i === count - 1);
            i++;
            at = 0;
        }
        return undefined;
    };
    return run();
}
/**
 * How many steps a seek to `ms` runs when they are all whole 1/60 s steps, or null when the last one is shorter (a seek to 0 runs one step with no
 * time in it). The page stands on the same picture after those steps whether a seek or a stepping run them, so a later step may go on from there.
 */
export function gridSteps(ms) {
    const plan = seekPlan(ms, []);
    return plan.dt(plan.count - 1) === STEP ? plan.count : null;
}
/**
 * The steps of a seek to `ms` and the events of `log` it feeds: whole 1/60 s steps and one shorter step for the remainder; each event fed before
 * the first step that starts at or after its time; an event later than the start of the last step dropped. Throws a RangeError for a time before 0.
 */
export function seekPlan(ms, log) {
    if (!Number.isFinite(ms) || ms < 0)
        throw new RangeError(`seek: ${ms} ms is not a time at or after 0`);
    const sec = ms / 1000;
    const whole = Math.floor(sec / STEP + EPS);
    const rest = sec - whole * STEP;
    const steps = whole + (rest > EPS ? 1 : 0);
    const count = Math.max(1, steps);
    const dt = (i) => (steps === 0 ? 0 : i < whole ? STEP : rest);
    const events = [...log].sort((a, b) => timeOf(a) - timeOf(b));
    const fed = [];
    let next = 0;
    let now = 0;
    for (let i = 0; i < count; i++) {
        while (next < events.length && timeOf(events[next]) <= now + EPS)
            fed.push({ e: events[next++], step: i });
        now += dt(i);
    }
    return { count, dt, fed };
}
/**
 * The page-clock time (seconds) of the step a seek feeds an event logged at `t` before: the first step start at or after `t`, by `seekPlan`'s
 * rule and its sum of steps. Live play's frames fall anywhere; page code that starts its own time from a logged input (a film clock)
 * counts that time from here in live play too, so both runs start it at the same page time.
 */
export function fedAt(t) {
    let now = 0;
    while (t > now + EPS)
        now += STEP;
    return now;
}
/** The scroll position a seek to `ms` with `log` leaves the window at: the last scroll event it feeds (`seekPlan`), or 0 (a seek starts at the top). */
export function seekEndScroll(ms, log) {
    let y = 0;
    for (const { e } of seekPlan(ms, log).fed)
        if ("kind" in e && e.kind === "scroll")
            y = e.y;
    return y;
}
/**
 * Puts a beat clock at beat `beat`, `t` seconds in: every beat on the way to it built (p 1), every other beat at its start.
 * The clock has no setter, so this drives it: it fills the beats on the way to `beat`, drains `beat` back to 0 the way a back
 * navigation does, enters it going forward, then steps `t` in whole 1/60 s steps and one shorter one.
 * Throws a RangeError for a beat the sheet does not have.
 */
export function placeBeat(clock, beat, t) {
    if (!Number.isFinite(t) || t < 0)
        throw new RangeError(`seekScene: ${t} s is not a time at or after 0`);
    clock.reset();
    clock.go(beat);
    if (beat > 0) {
        clock.settle();
        clock.back(); // to the beat it hangs off: the beat before it on a line
        // Later beats drain while the clock steps, so this ends: each step takes a fixed share off p.
        while ((clock.p[beat] ?? 0) > 0)
            clock.step(STEP);
        clock.go(beat);
    }
    for (let left = t; left > EPS;) {
        const d = Math.min(STEP, left);
        clock.step(d);
        left -= d;
    }
}
