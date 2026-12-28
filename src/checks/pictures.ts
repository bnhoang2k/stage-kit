import type { PageHandle } from "./harness.js";
import { drive, type GateWindow } from "./page-driver.js";

/** What one look at a view's target found: how many pixels it has, how many hold a channel that is no finite number and where the first is, and whether anything shows. */
export type Look = { pixels: number; holes: number; x: number; y: number; ink: boolean };

/** The checks that look at whole pictures of a view. `walk`: the gate's own walk down the page. `glance`: one look at a view that no check of the run looked at. `replay`: the last look at a view that was empty in all of those. */
export type Looker = "walk" | "seek-twice" | "reduced-collapse" | "hand-off" | "scrub-symmetry" | "view moments" | "glance" | "replay";

/**
 * Every picture of a view that a run read. A comparison says nothing of a pixel that is no number in both pictures, nor of two empty ones, so what each
 * look finds is kept here, and the gate judges it once for the whole run (`failures`).
 */
export class Pictures {
  readonly #views = new Map<string, { hole: (Look & { when: string }) | null; ink: boolean; by: Set<Looker> }>();
  /** The views a replay saw to the end of their last beat. */
  readonly #ended = new Set<string>();

  note(id: string, by: Looker, when: string, look: Look): void {
    const v = this.#views.get(id) ?? { hole: null, ink: false, by: new Set<Looker>() };
    this.#views.set(id, v);
    v.by.add(by);
    if (look.ink) v.ink = true;
    if (look.holes > 0) v.hole ??= { ...look, when };
  }

  /** Looks at the target of each view of `ids` that has one, as it was last drawn. */
  async read(h: PageHandle, ids: readonly string[], by: Looker, when: string): Promise<void> {
    if (ids.length === 0) return;
    await drive(h);
    const looks = await h.page.evaluate((ids) => {
      const w = window as unknown as GateWindow;
      return ids.map((id) => {
        const t = w.__stage.target(id);
        return t && w.__gate.look(t);
      });
    }, ids);
    looks.forEach((l, k) => l && this.note(ids[k] as string, by, when, l));
  }

  /** Whether anything has looked at view `id`. */
  has(id: string): boolean {
    return this.#views.has(id);
  }

  /** The views that showed nothing in any picture so far. */
  empty(): string[] {
    return [...this.#views].filter(([, v]) => !v.ink).map(([id]) => id);
  }

  /** Keeps that view `id` was looked at all the way through its sheet, to the end of its last beat. */
  seenThrough(id: string): void {
    this.#ended.add(id);
  }

  /**
   * A view with a pixel that is no number, and a view that showed nothing at all. The second is said only of one that was looked at with its beats at
   * their end, under reduced motion or by the replay: one that comes in on an input is empty before it. Any other is `untested`.
   */
  failures(): string[] {
    const out: string[] = [];
    for (const [id, v] of this.#views) {
      if (v.hole) out.push(`page: view "${id}" drew ${v.hole.holes} of ${v.hole.pixels} pixels with a value that is no finite number, the first at (${v.hole.x}, ${v.hole.y}), ${v.hole.when}`);
      else if (!v.ink && this.#atEnd(id)) out.push(`page: view "${id}" showed nothing: its picture was empty each time the gate looked; one that an input brings in needs --log`);
    }
    return out;
  }

  /** The views that showed nothing and may still have something to show, one phrase each. */
  untested(): string[] {
    return this.empty().filter((id) => !this.#atEnd(id)).map((id) => `view "${id}": its picture was empty each time the gate looked, and it was not looked at with its beats at their end`);
  }

  #atEnd(id: string): boolean {
    return this.#ended.has(id) || this.#views.get(id)?.by.has("reduced-collapse") === true;
  }
}
