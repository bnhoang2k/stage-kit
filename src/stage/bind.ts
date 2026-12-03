import type { BeatClock } from "../clock/beat-clock.js";
import { writeAnimations } from "./waapi.js";

type Binding = { el: Element; owner: string; cueId: string; write: (el: Element, v: number) => void };

export type Bindings = {
  /** Adds a binding. The returned function removes it. */
  add(el: Element, owner: string, cueId: string, write: (el: Element, v: number) => void): () => void;
  /** Frame step 2: every binding writes the eased value of its cue. An owner with no clock is skipped; a binding that throws is logged once and dropped. */
  run(clockOf: (owner: string) => BeatClock | undefined): void;
  /** Removes every binding of one owner (a player that is gone). */
  dropOwner(owner: string): void;
  clear(): void;
  /** The elements the stage writes to now (every live binding's element), for the gate's `page-seek`. */
  elements(): Element[];
  /** The elements whose CSS transitions and animations run on the page clock: every bound element but the cue-owned ones (`bindAnimations`). */
  clocked(): Element[];
};

/** Cue-driven writes to page content. The stage calls `run` before it reads any box, so a box never trails its placeholder. */
export function createBindings(): Bindings {
  const list = new Set<Binding>();
  return {
    add(el, owner, cueId, write) {
      const b: Binding = { el, owner, cueId, write };
      list.add(b);
      return () => {
        list.delete(b);
      };
    },
    run(clockOf) {
      for (const b of [...list]) {
        const clock = clockOf(b.owner);
        if (!clock) continue;
        try {
          b.write(b.el, clock.k(b.cueId));
        } catch (e) {
          list.delete(b);
          console.error(`stage-kit: binding of cue "${b.cueId}" on "${b.owner}" failed and was removed: ${e instanceof Error ? e.message : String(e)}`);
        }
      }
    },
    dropOwner(owner) {
      for (const b of [...list]) if (b.owner === owner) list.delete(b);
    },
    clear: () => list.clear(),
    elements: () => [...new Set([...list].map((b) => b.el))],
    clocked: () => [...new Set([...list].filter((b) => b.write !== writeAnimations).map((b) => b.el))],
  };
}
