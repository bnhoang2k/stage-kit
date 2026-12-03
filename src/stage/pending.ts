/**
 * The pending barrier (`Stage.pending`): async work a seek, or a log the gate feeds, must not outrun. A page registers a promise for work
 * that changes the stage off the page clock (an engine import, a lazily mounted section, an async `create`); a replay that reaches a
 * moment with work pending holds the page clock there until the work settles. Live play never waits: it only counts.
 */

/**
 * A registered work still pending after a replay has held this many frames for it is dropped from the barrier and listed as late: 60 s at
 * 60 Hz. A hang guard, not a tolerance; counted in held frames (the kit reads no wall clock). A proposed value, not a measure.
 */
export const PENDING_LIMIT_FRAMES = 3600;

export type Pending = {
  /** Registers `work`. `label` names it in `labels()` and in the late list. */
  add(work: PromiseLike<unknown>, label: string): void;
  /** How many registered works have not settled (late ones dropped). */
  count(): number;
  /** The labels of the works not settled now, in the order they were registered. */
  labels(): string[];
  /** The labels of works dropped for passing `PENDING_LIMIT_FRAMES`, in the order they were dropped. */
  late(): string[];
  /** One frame a replay held for the works pending now: each counts it, and one past the limit is dropped (logged once, listed in `late()`). */
  held(): void;
  /**
   * Null when nothing is pending. Otherwise a promise that resolves once nothing is: every work settled (or dropped as late), then two frames
   * with nothing new registered, so what the work set going (an observer callback, a React commit, a view's own async `create`) has
   * registered too. It polls once a frame.
   */
  drain(): Promise<void> | null;
};

type Work = { label: string; waited: number };

export function createPending(opts: { frame: (cb: () => void) => void; limitFrames?: number }): Pending {
  const limit = opts.limitFrames ?? PENDING_LIMIT_FRAMES;
  const works = new Set<Work>();
  const lateList: string[] = [];
  const held = (): void => {
    for (const w of works) {
      if (++w.waited < limit) continue;
      works.delete(w);
      lateList.push(w.label);
      console.error(`stage-kit: pending work "${w.label}" did not settle in ${limit} held frames; a replay goes on without it`);
    }
  };
  const drainAll = (): Promise<void> =>
    new Promise<void>((resolve) => {
      let clear = 0;
      const poll = (): void => {
        held();
        clear = works.size === 0 ? clear + 1 : 0;
        if (clear >= 2) resolve();
        else opts.frame(poll);
      };
      opts.frame(poll);
    });
  return {
    add(work, label) {
      const w: Work = { label, waited: 0 };
      works.add(w);
      const off = (): void => void works.delete(w);
      Promise.resolve(work).then(off, off);
    },
    count: () => works.size,
    labels: () => [...works].map((w) => w.label),
    late: () => [...lateList],
    held,
    drain: () => (works.size === 0 ? null : drainAll()),
  };
}
