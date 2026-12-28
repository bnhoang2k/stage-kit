import type { Box } from "../types.js";

/**
 * Everything one frame leaves for the next to read. The stage holds it in one object, so a seek that replaces the object starts as a page that has
 * run no frame. A new value a frame carries over goes here, never in a variable of its own beside it: then no reset can miss it. What a frame keeps
 * outside it (the page's reach, the owed warm-up, the scheduler's decisions, a view's mode, which scenes ran) each frame writes before it reads.
 */
export type FrameMemory = {
  /** The frame index: the grain's and the dither's seed. */
  frameIndex: number;
  /** The wall time (ms, the frames' timebase) of the last live frame, or undefined when the next one counts no time. */
  last: number | undefined;
  /** The scroll position the last frame read, to guess where the boxes are before they are read. */
  scrollAt: number;
  /** The scroll position step 3 read the boxes at, x and y. The canvas is placed for exactly this position. */
  readAt: { x: number; y: number };
  /** The page time of the last frame whose step 3 read a scroll position other than the frame before's; -Infinity before any scroll. */
  scrolledAt: number;
  /**
   * Seconds of frames run while a film's video held the page clock still (`PageClock.follow` on a paused video): added to the page time a scroll settles
   * by, so a scroll over a parked film settles and the stage can sleep. 0 on a page with no film, where the scroll settles by the page clock alone.
   */
  heldStill: number;
  /** The page clock at the last frame (for `heldStill`). */
  lastClockT: number;
  /** The cut-off wall time (ms) the next frame's players hear (`PlayerHooks.step`'s `gapMs`): a live frame's own, or the logged gaps a seek fed. */
  frameGap: number;
  /** Under the `hold` test hook: real time (s) shown on screen and not yet run as a whole step (`heldSteps`). */
  owed: number;
  /** A view moved in the last frame drawn: its scene answered neither `same` nor `rest`, or a hand-off ran. */
  moved: boolean;
  /** Frames are running slow (`s.slow`, slow.ts). While it is true the stage does not sleep: the still picture draws once more without it. */
  slow: boolean;
  /** Live frames in a row, up to the last one, that found the page quiet. The stage sleeps at `QUIET_FRAMES`. */
  quiet: number;
};

/** What one frame of a view leaves for its next. */
export type ViewMemory = {
  /** The cutout box composited in the last frame. */
  box: Box | null;
  /** On screen: not hidden, and the box (inside its clip) meets the drawn band (the window and the margin above and below it). */
  drawn: boolean;
  /** In the window itself, not only in the margin band above or below it. */
  inWindow: boolean;
  /** The beat clock already took this frame's step in frame step 2 (so a binding sees the same value the scene will). */
  stepped: boolean;
  needsRender: boolean;
  /** The page time (s) of the first update in the unbroken run of updates that answered `same` or `rest`; null when the last update answered neither. */
  restSince: number | null;
  /** The scene's last `update` answered `same`: its picture holds still (the stage may sleep). `rest` is not enough: it moves on its clock. */
  same: boolean;
  /** The scene's last `update` answered `rest`: only motion on its own clock is left. The grain may hold (`SceneDef.restGrain`); the stage stays awake. */
  rest: boolean;
};

/** The memory of a page that has run no frame, at scroll position `scrollY`. */
export const freshFrameMemory = (scrollY: number): FrameMemory => ({
  frameIndex: 0,
  last: undefined,
  scrollAt: scrollY,
  readAt: { x: 0, y: 0 },
  scrolledAt: -Infinity,
  heldStill: 0,
  lastClockT: 0,
  frameGap: 0,
  owed: 0,
  moved: false,
  slow: false,
  quiet: 0,
});

/** The memory of a view no frame has seen. */
export const freshViewMemory = (): ViewMemory => ({
  box: null,
  drawn: false,
  inWindow: false,
  stepped: false,
  needsRender: true,
  restSince: null,
  same: false,
  rest: false,
});
