/** Longest step one frame may advance, seconds. src: the source site at 1cc8568, `Math.min(0.1, Math.max(0, now - last))`. */
export const MAX_DT = 0.1;

/** Fixed step for seeked or stepped playback, seconds. src: 60 Hz display frame, 1/60 s. */
export const STEP = 1 / 60;

export type PageClock = {
  readonly t: number;
  /** Add one clamped step to `t` and return the step used. A hidden tab gives one step of MAX_DT, never a jump. */
  advance(realDt: number): number;
  /** Set `t` directly. Used when seeking. */
  set(t: number): void;
};

export function createPageClock(): PageClock {
  let t = 0;
  return {
    get t() {
      return t;
    },
    advance(realDt) {
      const dt = Math.min(MAX_DT, Math.max(0, realDt));
      t += dt;
      return dt;
    },
    set(next) {
      t = next;
    },
  };
}
