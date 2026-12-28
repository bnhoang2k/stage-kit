// The slow watch: says whether frames are running slow while a view moves, so a costly effect can take fewer samples (`s.slow`). It reads the
// governor's numbers but counts hand-off frames too: the governor's average leaves them out, and a film can be one long hand-off. It is pure: it
// reads no clock. The stage hands it each frame's length.

import { GOVERNOR } from "./governor.js";

export type SlowWatch = {
  /**
   * Takes one frame: its length in ms, and whether a view moved in the frame before it. True once `GOVERNOR.slowRun` frames in a row of one move
   * each missed their beat, until the move ends. A move's first frame is not measured, since its length includes any sleep before it. A frame over
   * `GOVERNOR.ignoreOver` and one of no length change nothing.
   */
  frame(dtMs: number, moving: boolean): boolean;
};

export function createSlowWatch(): SlowWatch {
  let moving = false;
  let run = 0;
  let slow = false;
  return {
    frame(ms, now) {
      if (!now || !moving) {
        moving = now;
        run = 0;
        slow = false;
      } else if (ms > 0 && ms <= GOVERNOR.ignoreOver) {
        run = ms > GOVERNOR.slow ? run + 1 : 0;
        if (run >= GOVERNOR.slowRun) slow = true;
      }
      return slow;
    },
  };
}
