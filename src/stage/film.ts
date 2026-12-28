// The film machine and the frame watcher. A film view plays a recorded video first; the live scene takes over once it is loaded and
// warm; the video takes back, once and for good, if live falls behind. Both parts are pure: they read no clock, no random and no
// frame callback. The stage hands each frame's length to the watcher and each event to the machine.

import { GOVERNOR } from "./governor.ts";

/** What shows now. "video-final" is the video with no way back to live; "off" is a film that is not running. */
export type FilmState = "video" | "live" | "video-final" | "off";

/**
 * What can happen to a film. `warm`: live is loaded and every program on the warm list is compiled (the caller holds it back while
 * the video is stalled and sends it when the stall ends). `slow`: the frame watcher fired. `stalled`: the video stalled or resumed.
 * `ended`: the video ran to its end.
 */
export type FilmEvent = { kind: "warm" } | { kind: "slow" } | { kind: "stalled"; stalled: boolean } | { kind: "ended" };

/**
 * One step of the machine. Live and video trade places at most twice in a run: video to live on `warm`, live to "video-final" on
 * `slow`. "video-final" and "off" take no event. A video that falls behind or ends before live is up is final too, so a machine
 * that is behind never goes live later: `slow` in "video" is deliberate, the watch should not run during the video, so it only
 * reaches this state by a caller's choice. A stall alone never moves the machine: the machine keeps no memory of one, so the caller
 * must hold `warm` back while the video is stalled and send it when the stall ends.
 */
export function filmStep(s: FilmState, e: FilmEvent): FilmState {
  switch (s) {
    case "video":
      if (e.kind === "warm") return "live";
      if (e.kind === "slow" || e.kind === "ended") return "video-final";
      return s;
    case "live":
      return e.kind === "slow" ? "video-final" : s;
    default:
      return s;
  }
}

/** Frame time, in ms, of the one frame that alone hands back to the video. Same number the governor ignores frames above. */
const SPIKE_MS = GOVERNOR.ignoreOver;
/**
 * Accumulated frame time over the average threshold before a hand-back, in ms. The average must stay over 21 ms for 1.2 s. Same number the governor
 * waits before it steps the scale down: both ask how long slow frames must last before the stage acts on them.
 */
const HOLD_MS = GOVERNOR.downAfter;

export type FrameWatch = {
  /**
   * Takes one frame's length in ms; true when live has fallen behind. A frame of no length (0, negative, NaN) changes nothing. The
   * result is not latched: it stays true while the machine stays slow, so the caller acts on the first true (or relies on filmStep
   * ignoring `slow` once the state is "video-final").
   */
  sample(dtMs: number): boolean;
};

/**
 * The frame-time watcher for a live scene on show. It uses the governor's numbers: an average with weight 0.06 over 21 ms for 1.2 s of
 * frame time, or one frame over 200 ms. The average starts at the first frame's length capped at 21 ms (the threshold), so a first
 * frame that hitches right after the swap cannot put the average over the threshold by itself, and steady frames at or under 21 ms
 * never fire. A steady stream over 21 ms starts counting from its second frame. Dipping back under 21 ms restarts the 1.2 s.
 */
export function createFrameWatch(): FrameWatch {
  let rt = 0;
  let seeded = false;
  /** Unbroken frame time with the average over the threshold, ms. */
  let over = 0;
  return {
    sample(dtMs) {
      if (!(dtMs > 0)) return false;
      if (dtMs > SPIKE_MS) return true;
      if (seeded) rt = rt * (1 - GOVERNOR.ema) + dtMs * GOVERNOR.ema;
      else {
        rt = Math.min(dtMs, GOVERNOR.down);
        seeded = true;
      }
      over = rt > GOVERNOR.down ? over + dtMs : 0;
      return over >= HOLD_MS;
    },
  };
}
