import { EASES, springEase } from "./ease.js";
// src: a frame-by-frame study of a reference slide deck: a beat before the current one advances 3x faster.
export const CATCH_UP = 3;
// src: a frame-by-frame study of a reference slide deck: a beat after the current one drains at dt/dur * 2.4.
export const DRAIN = 2.4;
// src: a frame-by-frame study of a reference slide deck: advance when
// since > delay + dur + hold, with a default hold of 3 s.
export const DEFAULT_HOLD = 3;
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
/** The length of every beat of `sheet`, seconds: its `dur`, or the end of its last cue. A spring cue lasts as long as its settling curve. */
export function beatDurations(sheet) {
    return sheet.beats.map((b) => b.dur ?? b.cues.reduce((end, c) => Math.max(end, c.start + ("spring" in c ? springEase(c.spring.visualDuration, c.spring.bounce).dur : c.dur)), 0));
}
export function createBeatClock(sheet) {
    const beats = sheet.beats;
    const n = beats.length;
    if (n === 0)
        throw new RangeError("a cue sheet needs at least one beat");
    const springs = new Map();
    const cueAt = new Map();
    const cueLen = (c) => ("spring" in c ? springs.get(c.id).dur : c.dur);
    beats.forEach((b, bi) => {
        for (const c of b.cues) {
            if (cueAt.has(c.id))
                throw new RangeError("duplicate cue id " + c.id);
            if ("spring" in c)
                springs.set(c.id, springEase(c.spring.visualDuration, c.spring.bounce));
            cueAt.set(c.id, { beat: bi, cue: c });
        }
    });
    // A beat's dur defaults to the end of its last cue.
    const durs = beats.map((b) => b.dur ?? b.cues.reduce((end, c) => Math.max(end, c.start + cueLen(c)), 0));
    const p = new Array(n).fill(0);
    const since = new Array(n).fill(0);
    const triggered = new Array(n).fill(false);
    let beat = 0;
    let dir = 0;
    // A beat entered backward does not auto-advance until the next forward navigation or input().
    // src: a frame-by-frame study of a reference slide deck: auto-advance belongs to auto mode, not to the beat.
    let held = false;
    const waiting = () => beats[beat]?.drive === "input" && !triggered[beat];
    function enter(next, d) {
        if (d === 1) {
            // The viewer navigated past these beats, so an input beat among them no longer waits.
            for (let j = beat; j < next; j++)
                if (beats[j]?.drive === "input")
                    triggered[j] = true;
        }
        held = d === -1;
        beat = next;
        since[next] = 0;
        dir = d;
    }
    function advance() {
        if (beat < n - 1)
            enter(beat + 1, 1);
    }
    /** The part of a step of length `dt` that falls past the beat's delay. */
    function activeTime(i, dt) {
        since[i] = (since[i] ?? 0) + dt;
        return Math.min(dt, Math.max(0, (since[i] ?? 0) - (beats[i]?.delay ?? 0)));
    }
    function settled() {
        return p.every((v, i) => {
            if (i === beat && beats[i]?.drive === "scroll")
                return true;
            if (i === beat && waiting())
                return true;
            return v === (i <= beat ? 1 : 0);
        });
    }
    /** A move on to the next beat is owed: the current beat leaves on its own once its hold is over. */
    function owesAdvance() {
        const cur = beats[beat];
        return !!cur && !held && beat < n - 1 && (cur.drive === "time" || (cur.drive === "input" && triggered[beat] === true));
    }
    return {
        get p() {
            return p;
        },
        get still() {
            return settled() && !owesAdvance();
        },
        get beat() {
            return beat;
        },
        get dir() {
            return dir;
        },
        get waiting() {
            return waiting();
        },
        step(dt) {
            if (!(dt > 0))
                return;
            for (let i = 0; i < n; i++) {
                const dur = durs[i] ?? 0;
                let delta;
                if (i > beat) {
                    // Later beats drain, so going back plays the reveal in reverse.
                    since[i] = 0;
                    delta = -(dur > 0 ? (dt / dur) * DRAIN : 1);
                }
                else {
                    if (i === beat && (waiting() || beats[i]?.drive === "scroll"))
                        continue;
                    const active = activeTime(i, dt);
                    const rate = i < beat ? CATCH_UP : 1;
                    delta = dur > 0 ? (active / dur) * rate : active > 0 ? 1 : 0;
                }
                p[i] = clamp01((p[i] ?? 0) + delta);
                if (i > beat && p[i] === 0)
                    triggered[i] = false;
                // A fully un-built input beat waits for its interaction again.
            }
            const cur = beats[beat];
            if (cur && owesAdvance()) {
                if ((since[beat] ?? 0) > (cur.delay ?? 0) + (durs[beat] ?? 0) + (cur.hold ?? DEFAULT_HOLD))
                    advance();
            }
            if (settled())
                dir = 0;
        },
        advance,
        back() {
            if (beat > 0)
                enter(beat - 1, -1);
        },
        go(target) {
            if (!Number.isInteger(target) || target < 0 || target >= n) {
                throw new RangeError("beat " + target + " is outside 0.." + (n - 1));
            }
            if (target !== beat)
                enter(target, target > beat ? 1 : -1);
        },
        input() {
            if (waiting()) {
                triggered[beat] = true;
                since[beat] = 0;
                held = false;
            }
        },
        scroll(progress) {
            if (beats[beat]?.drive === "scroll" && !Number.isNaN(progress))
                p[beat] = clamp01(progress);
        },
        k(cueId) {
            const hit = cueAt.get(cueId);
            if (!hit)
                throw new RangeError("unknown cue id " + cueId);
            const localT = (p[hit.beat] ?? 0) * (durs[hit.beat] ?? 0);
            const c = hit.cue;
            if ("spring" in c) {
                const sp = springs.get(c.id);
                return sp.at(clamp01((localT - c.start) / sp.dur));
            }
            if (c.dur <= 0)
                return localT >= c.start ? 1 : 0;
            return EASES[c.ease](clamp01((localT - c.start) / c.dur));
        },
        at: () => (p[beat] ?? 0) * (durs[beat] ?? 0),
        settle() {
            for (let i = 0; i < n; i++) {
                if (i === beat && beats[i]?.drive === "scroll")
                    continue;
                // An input beat that waits shows its end state too; it stays untriggered, so nothing advances from it.
                p[i] = i <= beat ? 1 : 0;
            }
        },
        place(target, frac) {
            if (!Number.isInteger(target) || target < 0 || target >= n) {
                throw new RangeError("beat " + target + " is outside 0.." + (n - 1));
            }
            const f = clamp01(frac);
            p.fill(0);
            since.fill(0);
            triggered.fill(false);
            for (let i = 0; i < target; i++) {
                p[i] = 1;
                triggered[i] = true;
            }
            p[target] = f;
            triggered[target] = true;
            // The time spent in the beat matches its progress, so auto-advance counts from the right moment.
            since[target] = (beats[target]?.delay ?? 0) + f * (durs[target] ?? 0);
            beat = target;
            dir = 0;
            held = false;
        },
        reset() {
            p.fill(0);
            since.fill(0);
            triggered.fill(false);
            beat = 0;
            dir = 0;
            held = false;
        },
    };
}
