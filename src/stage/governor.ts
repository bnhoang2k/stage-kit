// The adaptive resolution governor: it watches the frame time and steps the render scale down when frames run slow,
// and back up when they run fast for long enough. It is pure: it reads no clock. The stage hands it each frame's length.
// src: a frame-by-frame study of a reference slide deck: its adaptive resolution governor, and its frame loop with dt clamp,
// hidden-tab and spike guards.

export const GOVERNOR = {
  /** Weight of a new frame in the average: rt = rt * 0.94 + dt * 0.06. src: the deck study. */
  ema: 0.06,
  /** Step down when the average is above this, ms. src: the deck study, "rt > 21 ms". */
  down: 21,
  /** Step up only while the average is under this, ms. src: the deck study, "under 18.5 ms". */
  up: 18.5,
  /** Seconds of frames under `up` before a step up. src: the deck study, "5 s of frames under 18.5 ms". */
  upAfter: 5,
  /** Render scales, largest first. src: the deck study, "J=[1,.84,.7,.58]". */
  scales: [1, 0.84, 0.7, 0.58],
  /** Step-ups allowed from one level. src: the deck study, "limited to 3 retries per level". */
  maxRetries: 3,
  /** Milliseconds a level must have lasted before a step down. src: the deck study, "after 1200 ms". */
  downAfter: 1200,
  /** Milliseconds a level must have lasted before a step up. src: the deck study, "with 6 s elapsed". */
  upElapsed: 6000,
  /** The average after any step, in milliseconds. src: the deck study, "resets the average to 14". */
  resetAvg: 14,
  /** A frame longer than this many milliseconds is ignored. src: the deck study, "ignores ... frames over 200 ms". */
  ignoreOver: 200,
} as const;

export type Governor = {
  /**
   * Takes one frame's length in ms and returns the scale to use now. A frame in a hand-off, a frame over 200 ms and a frame of no length
   * change nothing: they add nothing to the average, to the elapsed time or to the calm run. (The stage never calls it for a hidden tab.)
   */
  sample(dtMs: number, inHandoff: boolean): number;
  readonly scale: number;
};

export function createGovernor(): Governor {
  const G = GOVERNOR;
  let level = 0;
  let rt: number = G.resetAvg;
  /** Time spent at this level, ms. */
  let elapsed = 0;
  /** Unbroken time with the average under `up`, ms. */
  let calm = 0;
  /** Step-ups already made from each level. */
  const retries = G.scales.map(() => 0);

  const stepped = (): void => {
    rt = G.resetAvg;
    elapsed = 0;
    calm = 0;
  };

  return {
    sample(dtMs, inHandoff) {
      if (inHandoff || !(dtMs > 0) || dtMs > G.ignoreOver) return G.scales[level] as number;
      rt = rt * (1 - G.ema) + dtMs * G.ema;
      elapsed += dtMs;
      if (rt > G.down && elapsed >= G.downAfter && level < G.scales.length - 1) {
        level++;
        stepped();
        return G.scales[level] as number;
      }
      calm = rt < G.up ? calm + dtMs : 0;
      if (level > 0 && calm >= G.upAfter * 1000 && elapsed >= G.upElapsed && (retries[level] as number) < G.maxRetries) {
        retries[level] = (retries[level] as number) + 1;
        level--;
        stepped();
      }
      return G.scales[level] as number;
    },
    get scale() {
      return G.scales[level] as number;
    },
  };
}
