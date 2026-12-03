/**
 * The page's own CSS transitions and animations under the elements the stage binds, run on the page clock (the stage clocks them:
 * a seek once drew a section blank because its fade had started at the seek, at 0). The stage adopts an animation the step it first appears: paused, stamped with that step's page time, and from then set to the page
 * time since. Live frames and a seek's replay steps both call `run` in frame step 2, so live play to a time and a seek to it agree.
 */
/**
 * What a caller that clocks more than the bound elements (a page time that clocks the whole document) passes: `skip` says an animation is
 * another clock's (a page player's root, an element the stage binds), so it is never adopted, and one adopted before its owner came is handed
 * back to the document timeline from where it stands; `from` is the page time (s) a new animation is stamped at (the step's start on a seek's
 * grid, so live frames and a seek's steps stamp it alike). Only an animation first seen in this run whose current time is at most `fresh` ms
 * (the document's clock moved it by part of a frame since it began; default: any) is stamped there; one already running when the caller first
 * sees it (before its first step, after a lost context, handed over by an owner that went) or seen in an earlier run is adopted where it stands,
 * never restarted. `since(stamp, t)` is the caller's clock: the ms it counts from page time `stamp` to `t` (default `(t - stamp) * 1000`; a
 * page time may add the stalls it carried). Without them: every animation under `roots`, adopted where it stands.
 */
export type PageAnimationsOptions = { skip?: (a: Animation) => boolean; from?: number; fresh?: number; since?: (stamp: number, t: number) => number };

export type PageAnimations = {
  /** Frame step 2, after the bindings wrote: adopts every new CSS transition and animation under `roots` and sets every adopted one to `t` (page seconds). */
  run(roots: readonly Element[], t: number, opts?: PageAnimationsOptions): void;
  /**
   * A seek's reset, after the page's flags and values are back at their first values. Cancels every CSS transition under `roots` (the page at
   * time 0 has none in flight; the reset's own style change makes some), so the replay makes them again. A CSS animation that stays (one the
   * page shows from its first frame) is set back to its start, stamped at 0. Forgets every other stamp. A script animation is never touched.
   */
  reset(roots: readonly Element[], opts?: Pick<PageAnimationsOptions, "skip">): void;
  /**
   * The stage stops stepping (context loss, dispose): hands every adopted animation back to the document timeline from where it stands
   * (`play()`), and forgets the stamps. Without it the page's CSS would stay frozen at its last stepped value. The next `run` adopts what is
   * still running, again from where it stands.
   */
  release(): void;
  /** How many adopted animations are live now. */
  count(): number;
};

const isTransition = (a: Animation): boolean => "transitionProperty" in a;
const isCssAnimation = (a: Animation): boolean => "animationName" in a;

/** The time an animation's effect ends, ms from its start (delay included). Infinite for an endless one. */
function endOf(a: Animation): number {
  const end = a.effect?.getComputedTiming().endTime;
  return end === undefined ? 0 : Number(end);
}

/** Whether an animation's element is one of `roots` or inside one. A finished animation with no fill is not in `getAnimations`, so this reads its target. */
function isUnder(a: Animation, roots: readonly Element[]): boolean {
  const target = typeof KeyframeEffect !== "undefined" && a.effect instanceof KeyframeEffect ? a.effect.target : null;
  return target !== null && roots.some((r) => r === target || r.contains(target));
}

export function createPageAnimations(): PageAnimations {
  /**
   * Each adopted animation: the page time it was stamped at (s), and the ms its time stood at beyond the clock's count from there (0 for one
   * stamped where it began; its current time for one adopted where it stands).
   */
  const stamps = new Map<Animation, { at: number; off: number }>();
  /** Every animation a run has seen (adopted or not): one seen again is never stamped at `from`. */
  const met = new WeakSet<Animation>();
  /** Finished ones. A finished animation with a forward fill is still listed; this keeps it from being adopted again. */
  let done = new WeakSet<Animation>();
  /**
   * Finished CSS animations. One with no fill is no longer in `getAnimations`, so a seek back could not find it to set it back to its start;
   * this set keeps it (an idle one, which the browser cancelled when its rule went, is dropped).
   */
  const finished = new Set<Animation>();

  const under = (roots: readonly Element[]): Set<Animation> => {
    const out = new Set<Animation>();
    // `getAnimations` flushes style, so a transition the step's flag started exists now.
    for (const root of roots) for (const a of root.getAnimations({ subtree: true })) out.add(a);
    return out;
  };

  return {
    run(roots, t, opts) {
      const skip = opts?.skip;
      const since = opts?.since ?? ((at: number, now: number) => (now - at) * 1000);
      const seen = under(roots);
      for (const a of seen) {
        if (done.has(a)) continue;
        let stamp = stamps.get(a);
        if (skip && (stamp !== undefined || isTransition(a) || isCssAnimation(a)) && skip(a)) {
          // Another clock's: never adopted; one adopted before its owner came goes back to the document timeline from where it stands.
          if (stamp !== undefined) {
            stamps.delete(a);
            if (a.playState === "paused") a.play();
          }
          continue;
        }
        if (stamp === undefined) {
          // Only the page's CSS: a script animation (`el.animate`) keeps the page's own timing, and a seek leaves it alone.
          if (!isTransition(a) && !isCssAnimation(a)) continue;
          // A paused animation is not the page's running motion: a cue-owned one (`bindAnimations` paused it this step) or one the author paused.
          if (a.playState === "paused" || a.playState === "finished" || a.playState === "idle") continue;
          // Adopt where it stands: one already running when its root was first bound keeps its phase. A transition new in this step reads 0.
          // With `from`, a new one (first seen now, its current time under one frame) is stamped there whatever its current time: the document's
          // clock moved it by part of a frame (or since the page loaded) that a seek's synchronous steps never see. Any other keeps its phase.
          const ct = Number(a.currentTime ?? 0);
          const from = opts?.from;
          const fresh = from !== undefined && !met.has(a) && ct <= (opts?.fresh ?? Infinity);
          const at = from ?? t;
          stamp = fresh ? { at, off: 0 } : { at, off: ct - since(at, t) };
          a.pause();
          stamps.set(a, stamp);
        }
        const time = since(stamp.at, t) + stamp.off;
        if (time >= endOf(a)) {
          a.finish();
          stamps.delete(a);
          done.add(a);
          if (isCssAnimation(a)) finished.add(a);
        } else a.currentTime = time;
      }
      for (const a of seen) met.add(a);
      for (const a of finished) if (a.playState === "idle") finished.delete(a);
      // An adopted animation that is no longer under a bound root: one the browser replaced is idle and stays so; one whose root was unbound
      // goes back to the document timeline from where it is, never frozen.
      for (const a of [...stamps.keys()]) {
        if (seen.has(a)) continue;
        stamps.delete(a);
        if (a.playState === "paused") a.play();
      }
    },
    reset(roots, opts) {
      const skip = opts?.skip;
      const seen = under(roots);
      if (skip) for (const a of seen) if (skip(a)) seen.delete(a);
      const adopted = new Set(stamps.keys());
      stamps.clear();
      done = new WeakSet();
      // A finished CSS animation the page still has (its rule stays) starts again from 0, as a fresh page's would. An idle one is gone, and so
      // is one whose root was unbound: the stage no longer clocks it, so a seek must not play it again.
      const back = [...finished].filter((a) => a.playState !== "idle" && isUnder(a, roots) && !skip?.(a));
      finished.clear();
      for (const a of new Set([...seen, ...adopted, ...back])) {
        if (isTransition(a)) a.cancel();
        else if (isCssAnimation(a) && (seen.has(a) || back.includes(a))) {
          // Paused and never adopted: cue-owned or the author's, not the page clock's.
          if (a.playState === "paused" && !adopted.has(a)) continue;
          a.pause();
          a.currentTime = 0;
          stamps.set(a, { at: 0, off: 0 });
        }
      }
    },
    release() {
      for (const a of stamps.keys()) if (a.playState === "paused") a.play();
      stamps.clear();
      finished.clear();
    },
    count: () => stamps.size,
  };
}
