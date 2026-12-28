import type { StageHooks } from "../stage/hooks.js";
import type { Diff, GateState } from "./check.js";
import type { PageHandle } from "./harness.js";
import type { Look } from "./pictures.js";

/** `window.__stage` as the checks read it: the hooks the stage installs, with `state()` typed as the part the gate reads. */
export type StagePage = Omit<StageHooks, "state"> & { state(): GateState };

/**
 * What a check sees on one browser frame. `fresh`: what the stage drew last belongs to the page as it stands now, so the two may be compared. It is
 * true when the stage drew a frame since the last look, and while it sleeps (nothing changed since its last frame). The page clock alone does not
 * say so: reading the state moves a sleeping stage's clock on with no frame drawn.
 */
export type FrameLook = { s: GateState; fresh: boolean };

/** A view's picture, as `__stage.target()` gives it. */
export type Picture = { w: number; h: number; data: Float32Array };

/** The helpers `drive` puts on the page (`window.__gate`). */
export type Driver = {
  /**
   * Looks at the stage on every browser frame, after the stage's own callback, through the page's original `requestAnimationFrame`, so no gate
   * wrapper counts it. The stage asks for its next frame inside this one, before the look does, so its callback stands first. A stage that slept
   * asks late, when an event wakes it: the look that finds it awake with no frame drawn asks again after this browser frame, so it stands behind the
   * stage again. Ends with the first answer of `look` that is not undefined, or with "stalled" when the
   * page clock has not moved for `limit` ms with no work pending: a clock the pending barrier holds (`Stage.pending`) is not a stalled stage.
   * `now`: the first look is at once, not on the next frame.
   */
  eachFrame<T>(limit: number, look: (f: FrameLook) => T | undefined, now?: boolean): Promise<T | "stalled">;
  /** What picture `t` (a `target()` read) holds. A value over what a half-float target can hold is stored as endless, so it counts as no number too. */
  look(t: Picture): Look;
  /**
   * The largest difference between two pictures and where it is. Endless where one of the two holds no number and the other does, and for two of
   * different sizes. Where both hold none there is nothing to compare: `look` finds those.
   */
  compare(a: Picture, b: Picture): Diff;
  /** Scrolls to `y` at once, whatever the page's `scroll-behavior` is. */
  scrollAt(y: number): void;
};

/** The page's window once `drive` ran. Used inside `page.evaluate`, where only the type crosses. */
export type GateWindow = { __stage: StagePage; __gate: Driver };

/**
 * Puts the driver on the page (once; a second call does nothing). Every check that watches live frames goes through it, so the rules for a stalled
 * stage, a held clock and a scroll are written once.
 */
export const drive = (h: PageHandle): Promise<void> =>
  h.page.evaluate(() => {
    type Originals = { requestAnimationFrame(cb: FrameRequestCallback): number; setTimeout(cb: () => void, ms: number): unknown };
    const w = window as unknown as GateWindow & { __stageOriginals?: Originals };
    if (w.__gate) return;
    w.__gate = {
      eachFrame: (limit, look, now = false) =>
        new Promise((resolve, reject) => {
          const raf = w.__stageOriginals?.requestAnimationFrame ?? requestAnimationFrame.bind(window);
          const later = w.__stageOriginals?.setTimeout ?? setTimeout.bind(window);
          let last = w.__stage.state().t;
          let drawn = w.__stage.frames();
          let lastAt = performance.now();
          const tick = (): void => {
            try {
              const s = w.__stage.state();
              const n = w.__stage.frames();
              const moved = s.t !== last;
              // Both: under the `hold` hook a screen faster than 60 Hz has frames with no step in them, which move no clock and draw nothing.
              const fresh = s.asleep || (moved && n !== drawn);
              if (moved || (s.pending?.count ?? 0) > 0) lastAt = performance.now();
              last = s.t;
              drawn = n;
              const out = look({ s, fresh });
              if (out !== undefined) return resolve(out);
              if (performance.now() - lastAt > limit) return resolve("stalled");
              if (fresh) raf(tick);
              else later(() => raf(tick), 0);
            } catch (e) {
              reject(e);
            }
          };
          if (now) tick();
          else raf(tick);
        }),
      look: ({ w, h, data }) => {
        let holes = 0;
        let first = 0;
        let ink = false;
        for (let i = 0; i < data.length; i += 4) {
          const sum = (data[i] as number) + (data[i + 1] as number) + (data[i + 2] as number) + (data[i + 3] as number);
          // A finite sum has four finite parts: none is over 65504, the most a target holds.
          if (!Number.isFinite(sum)) {
            if (holes++ === 0) first = i / 4;
          } else if (!ink) for (let c = 0; c < 4; c++) if ((data[i + c] as number) > 1 / 255) ink = true;
        }
        return { pixels: w * h, holes, x: first % w, y: Math.floor(first / w), ink: ink || holes > 0 };
      },
      compare: (a, b) => {
        if (a.w !== b.w || a.h !== b.h || a.data.length === 0) return { max: Infinity, x: 0, y: 0 };
        let max = 0;
        let where = 0;
        for (let i = 0; i < a.data.length; i++) {
          const p = a.data[i] as number;
          const q = b.data[i] as number;
          const d = Number.isFinite(p) && Number.isFinite(q) ? Math.abs(p - q) : Number.isFinite(p) === Number.isFinite(q) ? 0 : Infinity;
          if (d > max) {
            max = d;
            where = i;
          }
        }
        const px = Math.floor(where / 4);
        return { max, x: px % a.w, y: Math.floor(px / a.w) };
      },
      scrollAt: (y) => scrollTo({ top: y, behavior: "instant" }),
    };
  });
