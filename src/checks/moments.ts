import { DEFAULT_HOLD, beatDurations, beatParents, mainLine, nextBeat } from "../clock/beat-clock.js";
import { STEP } from "../clock/page-clock.js";
import type { CueSheet } from "../types.js";

/** The points of a hand-off's progress a check looks at besides the beats: a long hand-off holds much of a page that the beats alone would miss. */
export const QUARTERS = [0.25, 0.5, 0.75] as const;

/** The quarter points of each hand-off that runs from the page's load, in page-clock milliseconds: its `dur` is in seconds, from 0. */
export const quartersOf = (handoffs: readonly { dur: number; active: boolean }[]): number[] =>
  handoffs.filter((x) => x.active).flatMap((x) => QUARTERS.map((p) => Math.round(x.dur * p * 1000)));

/**
 * The moments (page-clock milliseconds) the seek checks go to: the midpoint and the end of every beat a sheet plays on its own. A `time` beat
 * starts when the one before it moves on (`delay + dur + hold` after that one began, hold 3 s unless the beat says: the clock's own rule in
 * `beat-clock.ts`). A `step` beat plays to its end and waits, so the sheet ends there. An `input` or `scroll` beat does not play by itself, so the
 * sheet ends before it. A beat the sheet marks as a clock (`clock: true` on a time or step beat: a time the page reads, or a schedule it counts
 * from input or idle, which it starts again at the end) does not settle,
 * so the sheet ends before it too: neither its midpoint nor its end is a moment. The result is sorted, with no repeats.
 */
export function momentsOf(sheets: readonly CueSheet[]): number[] {
  const out = new Set<number>();
  for (const sheet of sheets) {
    const durs = beatDurations(sheet);
    let start = 0;
    // The line the sheet plays by itself: a side beat (`after`) is reached only by `go()`, so it has no moment.
    for (const i of mainLine(beatParents(sheet))) {
      const b = sheet.beats[i] as CueSheet["beats"][number];
      if ((b.drive !== "time" && b.drive !== "step") || b.clock) break;
      const dur = durs[i] ?? 0;
      const delay = b.delay ?? 0;
      if (dur > 0) out.add(Math.round((start + delay + dur / 2) * 1000));
      out.add(Math.round((start + delay + dur) * 1000));
      if (b.drive === "step") break;
      start += delay + dur + (b.hold ?? DEFAULT_HOLD);
    }
  }
  return [...out].sort((a, b) => a - b);
}

/**
 * One scrub plan for a view, in page-clock seconds: when to step into beat 1 and when to go back; `end` is when the drain is done and the two runs
 * are compared. A cut trip has no `end`: the view says when it has come to rest (`restSince`), and the check finds that moment (`REST_FRAMES`, `REST_CAP`).
 */
export type ScrubPlan = { step: number; back: number; end?: number; wait?: number };

/**
 * How many frames of unbroken `same` or `rest` answers a view must give after a cut back before the scrub compares it with a fresh run.
 * Three frames outlast one frame's lucky answer; the view's own word, not a time, decides the rest.
 */
export const REST_FRAMES = 3;

/**
 * The most a cut trip waits (seconds after the cut back) for the view to come to rest. It bounds the wait and is never a comparison time: a view
 * that has not rested by then fails, named. (src: the clock's `DEFAULT_HOLD` of 3 s is the time a landed beat is
 * held; a spring or a pass on `dt` that has not settled in three of those is a fault of the view, not a slow one).
 */
export const REST_CAP = 10;

/** How long a cut trip stays in the next beat: two frames, so the view takes the cut and draws it before it goes back. */
export const CUT_STAY = 2 * STEP;

/**
 * The trip from a step at `step` (page-clock seconds) into a next beat of length `dur1`, out of a beat with `room` seconds before it moves on by
 * itself (Infinity for a step beat), or null when it does not fit.
 * - A next beat with length: the run stays in it for `x`, half its length but at most a quarter of `room`, so the trip (forward `x`, drain
 *   `x / drain`) stays inside the room; the end is `2 * STEP` after the drain should finish.
 * - A next beat of length 0 (a cut): the clock lands it in one frame and drains it in one frame. The run stays `CUT_STAY` and goes back; there is
 *   no fixed end, the view's `restSince` says when to compare. The wait is `REST_CAP`, or less when `room` is shorter; null when that is less than `REST_FRAMES + 1` frames (the first frame after the cut back does not count, as `restTime` counts it).
 */
export function tripFrom(step: number, room: number, dur1: number, drain: number): ScrubPlan | null {
  if (!(dur1 >= 0)) return null;
  if (dur1 > 0) {
    const x = Math.min(dur1 / 2, room / 4);
    const back = step + x;
    return { step, back, end: back + x / drain + 2 * STEP };
  }
  // The wait is bounded by the room (the beat cut out of moves on by itself), never lengthened to fit REST_CAP.
  const wait = Math.min(REST_CAP, room - CUT_STAY - 4 * STEP);
  if (!(wait >= (REST_FRAMES + 1) * STEP - 1e-9)) return null;
  return { step, back: step + CUT_STAY, wait };
}

/** The failure line for a cut view that did not rest in time: it names the window, since the view may have rested too late rather than never. */
export function restFailure(id: string, wait: number): string {
  return `scrub-symmetry: view "${id}" did not rest for ${REST_FRAMES} frames by ${+wait.toFixed(3)} s after the cut back`;
}

/**
 * The page time (seconds) to compare a cut trip at, given the `restSince` the view reported: `REST_FRAMES` frames after the view rests, and never
 * before the cut back (a view that answers `rest` across the cut has a `restSince` from before it; the comparison counts from one frame after the
 * back). Null when that is later than `back + wait` or the view did not report one.
 */
export function restTime(back: number, restSince: number | null, wait: number = REST_CAP): number | null {
  if (restSince === null) return null;
  const at = Math.max(restSince, back + STEP) + REST_FRAMES * STEP;
  return at <= back + wait + 1e-9 ? at : null;
}

/**
 * When to step into beat 1 and back out again, so the path ends where a fresh run holds at the end of beat 0.
 * The step lands `2 * STEP` after beat 0 ends, so beat 0 is complete; the trip is `tripFrom`'s, with beat 0's hold as the room when beat 0 is
 * driven by time (a step beat waits, so its room has no end). Returns null when the sheet has no two beats to scrub between, or the trip does not fit.
 */
export function scrubPlan(sheet: CueSheet, drain: number): ScrubPlan | null {
  const b0 = sheet.beats[0];
  const i1 = b0 ? nextBeat(beatParents(sheet), 0) : -1; // the beat that follows the first
  if (!b0 || i1 < 0 || (b0.drive !== "time" && b0.drive !== "step")) return null;
  const durs = beatDurations(sheet);
  const e0 = (b0.delay ?? 0) + (durs[0] ?? 0);
  const room = b0.drive === "time" ? (b0.hold ?? DEFAULT_HOLD) : Infinity;
  return tripFrom(e0 + 2 * STEP, room, durs[i1] ?? 0, drain);
}

/** The end of every beat a sheet plays on its own, as `{ id, ms }` (page-clock milliseconds), by the same rules as `momentsOf`. */
export function beatEnds(sheet: CueSheet): { id: string; ms: number }[] {
  const out: { id: string; ms: number }[] = [];
  const durs = beatDurations(sheet);
  let start = 0;
  for (const i of mainLine(beatParents(sheet))) {
    const b = sheet.beats[i] as CueSheet["beats"][number];
    if ((b.drive !== "time" && b.drive !== "step") || b.clock) break;
    out.push({ id: b.id, ms: Math.round((start + (b.delay ?? 0) + (durs[i] ?? 0)) * 1000) });
    if (b.drive === "step") break;
    start += (b.delay ?? 0) + (durs[i] ?? 0) + (b.hold ?? DEFAULT_HOLD);
  }
  return out;
}

/** The most moments `logMoments` returns. At about 25 s a moment (two fresh pages each), 4 keeps seek-twice under the 150 s bound. */
export const MAX_LOG_MOMENTS = 4;

/** The midpoint (milliseconds) of each gap between the times of the viewer's inputs in `log` (not a scroll, not a stall), before any thinning. */
export function gapsOf(log: readonly { t: number; kind?: string }[]): number[] {
  const times = [...new Set(log.filter((e) => e.kind !== "gap" && e.kind !== "scroll").map((e) => e.t))].sort((a, b) => a - b);
  return times.slice(1).map((t, i) => Math.round((((times[i] as number) + t) / 2) * 1000));
}

/**
 * The moments (log-clock milliseconds) the seek checks go to with `--log`: the midpoint of each gap between the times of the viewer's inputs that
 * are not scrolls or stalls (a "gap" event measures a frame, not a viewer: every gap between inputs, so each logged step sits between two comparisons), and the last event plus `settleMs` plus `2 * STEP` (the page
 * after its last input has played out). Events at one time make no gap. When more than `MAX_LOG_MOMENTS` would result, the last one stays and the
 * gaps are thinned evenly.
 */
export function logMoments(log: readonly { t: number; kind?: string }[], settleMs: number): number[] {
  const gaps = gapsOf(log);
  log = log.filter((e) => e.kind !== "gap");
  if (log.length === 0) return [];
  const last = Math.max(...log.map((e) => e.t));
  const end = Math.round(last * 1000 + settleMs + 2 * STEP * 1000);
  const room = MAX_LOG_MOMENTS - 1;
  const kept = gaps.length <= room ? gaps : Array.from({ length: room }, (_, k) => gaps[Math.floor(((k + 0.5) * gaps.length) / room)] as number);
  return [...new Set([...kept, end])].sort((a, b) => a - b);
}
