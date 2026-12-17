import type { Cue, CueSheet } from "../types.js";
import { EASES, springEase } from "./ease.js";

// A beat before the current one advances 3x faster.
export const CATCH_UP = 3;
// A beat after the current one drains at dt/dur * 2.4.
export const DRAIN = 2.4;
// A beat advances when since > delay + dur + hold, with a default hold of 3 s.
export const DEFAULT_HOLD = 3;

export type BeatClock = {
  /** Progress 0..1 of every beat. The array is live: read it, do not write it. */
  readonly p: readonly number[];
  /** Index of the current beat. */
  readonly beat: number;
  /** Direction of the last navigation: 1 forward, -1 back, 0 at rest or before any. */
  readonly dir: -1 | 0 | 1;
  /** True while the current beat is an `input` beat that has not been triggered. */
  readonly waiting: boolean;
  /**
   * True when a step of any length changes nothing: every beat sits where it settles (a scroll beat and a waiting input beat count as settled)
   * and no move on to the next beat is owed (a `time` beat, or a triggered `input` beat, in its hold is not still). Only navigation, `input()` or
   * `scroll()` moves a still clock. The stage sleeps only while every clock is still.
   */
  readonly still: boolean;
  step(dt: number): void;
  /** Moves on to the first beat that follows the current one (`nextBeat`). Does nothing when none does. */
  advance(): void;
  /** Goes to the beat the current one hangs off (`beatParents`). Does nothing on the first beat. */
  back(): void;
  /** Cuts to any beat: the beats on the way to it catch up, every other beat drains. */
  go(beat: number): void;
  input(): void;
  scroll(progress: number): void;
  /** Eased value of one cue now. Spring cues may pass 1. Throws for an unknown id. */
  k(cueId: string): number;
  /** Seconds into the current beat. */
  at(): number;
  /** Reduced motion: every beat on the way to the current one, and the current one, sits at its end (p 1), every other beat at its start (p 0). A scroll beat keeps its own p. */
  settle(): void;
  reset(): void;
  /**
   * Puts the clock at beat `beat`, `frac` (0 to 1) of the way through it: every beat on the way to it complete, every other beat at its start, an input
   * beat among them triggered. Warm-up uses it to draw a beat part-way without playing the beats before it. Throws a RangeError for a beat the sheet
   * does not have.
   */
  place(beat: number, frac: number): void;
};

type Spring = ReturnType<typeof springEase>;

const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);

/**
 * The beat each beat of `sheet` hangs off, as an index: the beat its `after` names, or the beat before it; -1 for the first beat. A sheet with no
 * `after` is a line. With one, it is a tree: the beats that lead to the current beat play, every other beat drains. Throws a RangeError for an
 * `after` that names no earlier beat (a beat hangs off a beat written before it, so the order of the sheet is still an order to play it in), and
 * for a beat with no `after` written right after a beat that has one.
 */
export function beatParents(sheet: { beats: readonly { id: string; after?: string }[] }): number[] {
  return sheet.beats.map((b, i) => {
    // A beat with no `after` written after a side beat would hang off that side beat, and the line before it would end early without a word.
    if (b.after === undefined && sheet.beats[i - 1]?.after !== undefined) throw new RangeError("beat " + b.id + ": it follows a side beat, so it must say what it hangs off (after)");
    if (b.after === undefined) return i - 1;
    const at = sheet.beats.findIndex((x, j) => j < i && x.id === b.after);
    if (at < 0) throw new RangeError("beat " + b.id + ": after names no earlier beat (" + JSON.stringify(b.after) + ")");
    return at;
  });
}

/** True when beat `i` is `beat` or leads to it: `i` sits on the way from the first beat to `beat`. `parents` is `beatParents(sheet)`. */
export function onBeatPath(parents: readonly number[], beat: number, i: number): boolean {
  for (let j = beat; j >= 0; j = parents[j] ?? -1) if (j === i) return true;
  return false;
}

/** The first beat that hangs off `beat`, in the sheet's order: where `advance()` and a time beat's own move on go. -1 when none does. */
export function nextBeat(parents: readonly number[], beat: number): number {
  return parents.findIndex((par, j) => j > beat && par === beat);
}

/** The beats a sheet plays through by itself, in order: the first beat, then the first beat that follows each (`nextBeat`). A side beat is not among them. */
export function mainLine(parents: readonly number[]): number[] {
  const out: number[] = [];
  for (let i = parents.length > 0 ? 0 : -1; i >= 0; i = nextBeat(parents, i)) out.push(i);
  return out;
}

/** The length of every beat of `sheet`, seconds: its `dur`, or the end of its last cue. A spring cue lasts as long as its settling curve. */
export function beatDurations(sheet: CueSheet): number[] {
  return sheet.beats.map((b) => b.dur ?? b.cues.reduce((end, c) => Math.max(end, c.start + ("spring" in c ? springEase(c.spring.visualDuration, c.spring.bounce).dur : c.dur)), 0));
}

export function createBeatClock(sheet: CueSheet): BeatClock {
  const beats = sheet.beats;
  const n = beats.length;
  if (n === 0) throw new RangeError("a cue sheet needs at least one beat");

  const springs = new Map<string, Spring>();
  const cueAt = new Map<string, { beat: number; cue: Cue }>();
  const cueLen = (c: Cue): number => ("spring" in c ? (springs.get(c.id) as Spring).dur : c.dur);
  beats.forEach((b, bi) => {
    for (const c of b.cues) {
      if (cueAt.has(c.id)) throw new RangeError("duplicate cue id " + c.id);
      if ("spring" in c) springs.set(c.id, springEase(c.spring.visualDuration, c.spring.bounce));
      cueAt.set(c.id, { beat: bi, cue: c });
    }
  });
  // A beat's dur defaults to the end of its last cue.
  const durs = beats.map((b) => b.dur ?? b.cues.reduce((end, c) => Math.max(end, c.start + cueLen(c)), 0));

  const parents = beatParents(sheet);
  /** Beat `i` is the current beat or leads to it. */
  const on = (i: number): boolean => onBeatPath(parents, beat, i);

  const p: number[] = new Array<number>(n).fill(0);
  const since: number[] = new Array<number>(n).fill(0);
  const triggered: boolean[] = new Array<boolean>(n).fill(false);
  let beat = 0;
  let dir: -1 | 0 | 1 = 0;
  // A beat entered backward does not auto-advance until the next forward navigation or input().
  // Auto-advance belongs to auto mode, not to the beat.
  let held = false;

  const waiting = (): boolean => beats[beat]?.drive === "input" && !triggered[beat];

  function enter(next: number, d: -1 | 1): void {
    if (d === 1) {
      // The viewer navigated past the beats that lead to `next`, so an input beat among them no longer waits.
      for (let j = parents[next] ?? -1; j >= 0; j = parents[j] ?? -1) if (beats[j]?.drive === "input") triggered[j] = true;
    }
    held = d === -1;
    beat = next;
    since[next] = 0;
    dir = d;
  }

  function advance(): void {
    const next = nextBeat(parents, beat);
    if (next >= 0) enter(next, 1);
  }

  /** The part of a step of length `dt` that falls past the beat's delay. */
  function activeTime(i: number, dt: number): number {
    since[i] = (since[i] ?? 0) + dt;
    return Math.min(dt, Math.max(0, (since[i] ?? 0) - (beats[i]?.delay ?? 0)));
  }

  function settled(): boolean {
    return p.every((v, i) => {
      if (i === beat && beats[i]?.drive === "scroll") return true;
      if (i === beat && waiting()) return true;
      return v === (on(i) ? 1 : 0);
    });
  }

  /** A move on to the next beat is owed: the current beat leaves on its own once its hold is over. */
  function owesAdvance(): boolean {
    const cur = beats[beat];
    return !!cur && !held && nextBeat(parents, beat) >= 0 && (cur.drive === "time" || (cur.drive === "input" && triggered[beat] === true));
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
      if (!(dt > 0)) return;
      for (let i = 0; i < n; i++) {
        const dur = durs[i] ?? 0;
        let delta: number;
        const off = !on(i);
        if (off) {
          // Beats that are not on the way to the current one drain, so going back (or across to another branch) plays the reveal in reverse.
          since[i] = 0;
          delta = -(dur > 0 ? (dt / dur) * DRAIN : 1);
        } else {
          if (i === beat && (waiting() || beats[i]?.drive === "scroll")) continue;
          const active = activeTime(i, dt);
          const rate = i !== beat ? CATCH_UP : 1;
          delta = dur > 0 ? (active / dur) * rate : active > 0 ? 1 : 0;
        }
        p[i] = clamp01((p[i] ?? 0) + delta);
        if (off && p[i] === 0) triggered[i] = false;
        // A fully un-built input beat waits for its interaction again.
      }
      const cur = beats[beat];
      if (cur && owesAdvance()) {
        if ((since[beat] ?? 0) > (cur.delay ?? 0) + (durs[beat] ?? 0) + (cur.hold ?? DEFAULT_HOLD)) advance();
      }
      if (settled()) dir = 0;
    },
    advance,
    back() {
      const par = parents[beat] ?? -1;
      if (par >= 0) enter(par, -1);
    },
    go(target) {
      if (!Number.isInteger(target) || target < 0 || target >= n) {
        throw new RangeError("beat " + target + " is outside 0.." + (n - 1));
      }
      // Back is a move to a beat that leads to the current one; a move down the line or across to another branch plays forward.
      if (target !== beat) enter(target, on(target) ? -1 : 1);
    },
    input() {
      if (waiting()) {
        triggered[beat] = true;
        since[beat] = 0;
        held = false;
      }
    },
    scroll(progress) {
      if (beats[beat]?.drive === "scroll" && !Number.isNaN(progress)) p[beat] = clamp01(progress);
    },
    k(cueId) {
      const hit = cueAt.get(cueId);
      if (!hit) throw new RangeError("unknown cue id " + cueId);
      const localT = (p[hit.beat] ?? 0) * (durs[hit.beat] ?? 0);
      const c = hit.cue;
      if ("spring" in c) {
        const sp = springs.get(c.id) as Spring;
        return sp.at(clamp01((localT - c.start) / sp.dur));
      }
      if (c.dur <= 0) return localT >= c.start ? 1 : 0;
      return EASES[c.ease](clamp01((localT - c.start) / c.dur));
    },
    at: () => (p[beat] ?? 0) * (durs[beat] ?? 0),
    settle() {
      for (let i = 0; i < n; i++) {
        if (i === beat && beats[i]?.drive === "scroll") continue;
        // An input beat that waits shows its end state too; it stays untriggered, so nothing advances from it.
        p[i] = on(i) ? 1 : 0;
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
      for (let i = parents[target] ?? -1; i >= 0; i = parents[i] ?? -1) {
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
