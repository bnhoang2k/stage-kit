// The governor: the render scale for frames where a view moves. It watches the length of moving frames, steps the scale down when they run slow and
// back up when they no longer do. A still picture always draws at full size. It is pure: it reads no clock. The stage hands it each frame's length.
//
// Two rules step down, each with a floor of its own, and they share one level:
// - the average rule (floor `minScale`): moving frames run slow for over a second;
// - the missed-beat rule (floor `moveScale`, off by default): two missed frames in a row inside a move. A display refreshes on a fixed beat, so a frame's
//   length says only "made it" or "missed": a frame that took 9 ms and one that took 16 ms both last 16.7 ms on a 60 Hz screen.
// It steps up between moves, after enough whole moves with no missed frame, or inside a long move once the average has stayed low.

export const GOVERNOR = {
  /** Render scales, largest first. */
  scales: [1, 0.84, 0.7, 0.58, 0.5],
  /** The floor of the average rule when the page names none. */
  minScale: 0.58,
  /** Weight of a new frame in the average: rt = rt * 0.94 + dt * 0.06. */
  ema: 0.06,
  /** Step down when the average is above this, ms. */
  down: 21,
  /** Step up only while the average is under this, ms. */
  up: 18.5,
  /** Seconds of frames under `up` before a step up inside a move. */
  upAfter: 5,
  /** Step-ups inside a move allowed from one level. */
  maxRetries: 3,
  /** Milliseconds a level must have lasted before the average steps it down. */
  downAfter: 1200,
  /** Milliseconds a level must have lasted before a step up inside a move. */
  upElapsed: 6000,
  /** The average after any step, in milliseconds. */
  resetAvg: 14,
  /** A frame longer than this many milliseconds is ignored: a wake from sleep or a hidden tab, not the move's own cost. */
  ignoreOver: 200,
  /** A frame longer than this, ms, missed its beat (60 Hz is 16.7 ms; the slack absorbs timer jitter). */
  slow: 20,
  /** Missed frames in a row that step the scale down one level (the missed-beat rule). */
  slowRun: 2,
  /** Clean moves a first step up between moves waits for. */
  upMoves: 1,
  /** The most clean moves a step up waits for: a step up that misses again doubles the wait, so a machine on the edge does not see slow frames at the start of every move. */
  upMovesMax: 16,
} as const;

export type Governor = {
  /**
   * Takes one frame: its length in ms, and whether a view moved in the frame before it. Returns the scale to draw this one at: 1 while nothing moves.
   * A move's first frame is not measured, since its length includes any sleep before it. A frame over 200 ms and one of no length change nothing. A
   * frame in a hand-off does not count toward the average: two scenes draw at once for a moment, which says nothing about the page after it.
   */
  frame(dtMs: number, moving: boolean, inHandoff?: boolean): number;
  /** The scale to draw at now. */
  readonly scale: number;
};

const inUnit = (name: string, v: number): number => {
  if (!(v > 0 && v <= 1)) throw new Error(`governor: ${name} must be in (0, 1], got ${v}`);
  return v;
};

/**
 * minScale: the smallest scale the average rule may step down to (default 0.58). 1 turns the rule off.
 * moveScale: the smallest scale the missed-beat rule may step down to. Left out or 1: the rule is off.
 */
export function createGovernor(opts: { minScale?: number; moveScale?: number } = {}): Governor {
  const G = GOVERNOR;
  const floor = inUnit("minScale", opts.minScale ?? G.minScale);
  const quickFloor = inUnit("moveScale", opts.moveScale ?? 1);
  const low = Math.min(floor, quickFloor);
  // A floor between two of the scales is a level of its own.
  const scales = [...new Set([...G.scales, floor, quickFloor])].filter((s) => s >= low).sort((a, b) => b - a);
  const at = (l: number): number => scales[l] as number;
  let level = 0;
  let moving = false;
  // the average rule
  let rt: number = G.resetAvg;
  /** Moving time spent at this level, ms. */
  let elapsed = 0;
  /** Unbroken moving time with the average under `up`, ms. */
  let calm = 0;
  /** Step-ups inside a move already made from each level. */
  const retries = scales.map(() => 0);
  // the missed-beat rule, and the step up between moves
  let run = 0;
  /** This move missed no frame so far. */
  let clean = true;
  /** This move began with a step up. */
  let tried = false;
  let cleanMoves = 0;
  let upMoves: number = G.upMoves;

  const step = (by: 1 | -1): void => {
    level += by;
    rt = G.resetAvg;
    elapsed = 0;
    calm = 0;
    run = 0;
    if (by === 1) {
      // A step up that missed again: the next one waits twice as long.
      if (tried) upMoves = Math.min(upMoves * 2, G.upMovesMax);
      tried = false;
      cleanMoves = 0;
    }
  };
  const canGo = (to: number): boolean => level < scales.length - 1 && at(level + 1) >= to;

  const begin = (): void => {
    moving = true;
    run = 0;
    clean = true;
    tried = false;
    if (level > 0 && cleanMoves >= upMoves) {
      step(-1);
      tried = true;
      cleanMoves = 0;
    }
  };
  const end = (): void => {
    moving = false;
    cleanMoves = clean ? cleanMoves + 1 : 0;
    // A step up that held through a whole move: the wait goes back to its first length.
    if (tried && clean) upMoves = G.upMoves;
  };
  const measure = (ms: number, inHandoff: boolean): void => {
    if (!(ms > 0) || ms > G.ignoreOver) return;
    if (ms > G.slow) {
      clean = false;
      if (++run >= G.slowRun && canGo(quickFloor)) return step(1);
    } else run = 0;
    if (inHandoff) return;
    rt = rt * (1 - G.ema) + ms * G.ema;
    elapsed += ms;
    if (rt > G.down && elapsed >= G.downAfter && canGo(floor)) return step(1);
    calm = rt < G.up ? calm + ms : 0;
    if (level > 0 && calm >= G.upAfter * 1000 && elapsed >= G.upElapsed && (retries[level] as number) < G.maxRetries) {
      retries[level] = (retries[level] as number) + 1;
      step(-1);
    }
  };

  return {
    frame(ms, now, inHandoff = false) {
      if (now && !moving) begin();
      else if (now) measure(ms, inHandoff);
      else if (moving) end();
      return moving ? at(level) : 1;
    },
    get scale() {
      return moving ? at(level) : 1;
    },
  };
}
