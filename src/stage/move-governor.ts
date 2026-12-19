// The move governor: the render scale for frames where a view moves (a camera glide, a hand-off), never for a still
// picture. It is pure: it reads no clock. The stage tells it when a move begins and ends and hands it each move
// frame's length.
//
// A display refreshes on a fixed beat, so a frame's length says only "made it" or "missed": a frame that took 9 ms and one
// that took 16 ms both last 16.7 ms on a 60 Hz screen. The governor therefore steps down on missed frames inside a move and
// steps up only between moves, after a whole move with no missed frame. A step up that misses again doubles how many
// clean moves the next step up waits for, so a machine on the edge does not see two slow frames at the start of every move.

export const MOVE_GOVERNOR = {
  /** A frame longer than this, ms, missed its beat (60 Hz is 16.7 ms; the slack absorbs timer jitter). */
  slow: 20,
  /** Missed frames in a row that step the scale down one level. */
  slowRun: 2,
  /** Render scales, largest first. */
  scales: [1, 0.84, 0.7, 0.58, 0.5],
  /** A frame longer than this, ms, is ignored: a wake from sleep or a hidden tab, not the move's own cost. */
  ignoreOver: 250,
  /** Clean moves a first step up waits for. */
  upAfter: 1,
  /** The most clean moves a step up waits for. */
  upAfterMax: 16,
} as const;

export type MoveGovernor = {
  /** A move starts. Steps up one level when enough moves before it ran with no missed frame. Returns the scale for the move. */
  begin(): number;
  /** Takes one move frame's length in ms and returns the scale to use from the next frame. */
  sample(dtMs: number): number;
  /** The move ended. */
  end(): void;
  /** The scale a move draws at now. */
  readonly scale: number;
};

/**
 * minScale: the smallest scale a move may draw at. The scales under it are left out. It must be in (0, 1]; 1 turns the
 * governor off (every move draws at full size).
 */
export function createMoveGovernor({ minScale }: { minScale: number }): MoveGovernor {
  if (!(minScale > 0 && minScale <= 1)) throw new Error(`move governor: minScale must be in (0, 1], got ${minScale}`);
  const G = MOVE_GOVERNOR;
  const scales: number[] = G.scales.filter((s) => s >= minScale);
  if (scales[scales.length - 1] !== minScale && minScale < 1) scales.push(minScale);
  let level = 0;
  let run = 0;
  /** This move missed no frame so far. */
  let clean = true;
  /** This move began with a step up. */
  let tried = false;
  let cleanMoves = 0;
  let upAfter: number = G.upAfter;
  let moving = false;

  return {
    begin() {
      moving = true;
      run = 0;
      clean = true;
      tried = false;
      if (level > 0 && cleanMoves >= upAfter) {
        level--;
        tried = true;
        cleanMoves = 0;
      }
      return scales[level] as number;
    },
    sample(dtMs) {
      if (!moving || !(dtMs > 0) || dtMs > G.ignoreOver) return scales[level] as number;
      if (dtMs <= G.slow) {
        run = 0;
        return scales[level] as number;
      }
      clean = false;
      run++;
      if (run >= G.slowRun && level < scales.length - 1) {
        level++;
        run = 0;
        // A step up that missed again: the next one waits twice as long.
        if (tried) upAfter = Math.min(upAfter * 2, G.upAfterMax);
        tried = false;
        cleanMoves = 0;
      }
      return scales[level] as number;
    },
    end() {
      if (!moving) return;
      moving = false;
      if (clean) cleanMoves++;
      else cleanMoves = 0;
      // A step up that held through a whole move: the wait goes back to its first length.
      if (tried && clean) upAfter = G.upAfter;
    },
    get scale() {
      return scales[level] as number;
    },
  };
}
