import type { BeatClock } from "../clock/beat-clock.js";
import type { StagePointer } from "../types.js";

/**
 * One thing the viewer did, stamped with the page clock `t` (seconds) at which the stage received it.
 * A pointer event is in the view's own coordinates. `step`, `back` and `input` are beat navigation of `owner`
 * (a view's scene id or a player's sheet scene id). `scroll` is the window's scroll position. `flag` is a page flag set through
 * `Stage.setFlag` (a section's open or close, say): a replay sets it again and calls the page's `Stage.onFlag` listeners, so whatever the page
 * does on an open (a landing player, its open DOM state) is rebuilt by the replay.
 *
 * Only what reaches the stage from outside its own frame and its own flag listeners is logged: a navigation or a flag the page sets inside a
 * binding, a scene update or a flag listener is the page's response to the stage, and a replay makes it again by running the same code.
 */
export type InputEvent =
  | { t: number; view: string; e: StagePointer }
  | { t: number; kind: "step" | "back" | "input"; owner: string }
  | { t: number; kind: "scroll"; y: number }
  | { t: number; kind: "flag"; name: string; v: boolean }
  /** A direct pick of a named beat: the clock cuts to it (`go`), no catch-up. Only a pick the viewer names; next and back stay "step"/"back". */
  | { t: number; kind: "go"; owner: string; beat: number }
  /** A named string value the page set (an application id): replayed like a flag. */
  | { t: number; kind: "value"; name: string; value: string }
  /**
   * A live frame longer than MAX_DT: `ms` is the wall time the page clock's cap cut off it, and `t` the page time the frame started at. A page
   * player hears it as `PlayerHooks.step`'s `gapMs` in that frame, and a seek replays it in the step it feeds it before, so a player that keeps
   * the cut-off time (a section's step player that runs on through a stall) lands where live play had it. The page clock never moves by it.
   */
  | { t: number; kind: "gap"; ms: number };

export type InputLog = {
  push(e: InputEvent): void;
  /** What is recorded now, in the order it came. */
  events(): readonly InputEvent[];
  /** Replaces the log with a copy of `e`. */
  load(e: InputEvent[]): void;
  clear(): void;
};

export function createInputLog(): InputLog {
  let list: InputEvent[] = [];
  return {
    push: (e) => void list.push(e),
    events: () => list,
    load(e) {
      list = [...e];
    },
    clear() {
      list = [];
    },
  };
}

/**
 * A beat clock whose `advance`, `back`, `input` and `go` also call `record` (`go` as a "go" event with its beat: a direct pick cuts). Everything else is the clock itself, so a page
 * reads `p`, `beat` and `k` as before. A seek drives the real clock and never this one, so a replay logs nothing. `touch`, when given, runs first on
 * each navigation and on `scroll` (the stage wakes there, and catches its clock up before the event's time is read).
 */
export function logNavigation(clock: BeatClock, owner: string, record: (e: InputEvent) => void, now: () => number, touch?: () => void): BeatClock {
  const wrapped = Object.create(clock) as BeatClock;
  const nav = (kind: "step" | "back" | "input", run: () => void) => (): void => {
    touch?.();
    record({ t: now(), kind, owner });
    run();
  };
  return Object.assign(wrapped, {
    advance: nav("step", () => clock.advance()),
    back: nav("back", () => clock.back()),
    input: nav("input", () => clock.input()),
    go: (beat: number): void => {
      touch?.();
      record({ t: now(), kind: "go", owner, beat });
      clock.go(beat);
    },
    scroll: (progress: number): void => {
      touch?.();
      clock.scroll(progress);
    },
  });
}
