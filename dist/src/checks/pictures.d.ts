import type { PageHandle } from "./harness.js";
/** What one look at a view's target found: how many pixels it has, how many hold a channel that is no finite number and where the first is, and whether anything shows. */
export type Look = {
    pixels: number;
    holes: number;
    x: number;
    y: number;
    ink: boolean;
};
/** The checks that look at whole pictures of a view. `walk`: the gate's own walk down the page. `glance`: one look at a view that no check of the run looked at. `replay`: the last look at a view that was empty in all of those. */
export type Looker = "walk" | "seek-twice" | "reduced-collapse" | "hand-off" | "scrub-symmetry" | "view moments" | "glance" | "replay";
/**
 * Every picture of a view that a run read. A comparison says nothing of a pixel that is no number in both pictures, nor of two empty ones, so what each
 * look finds is kept here, and the gate judges it once for the whole run (`failures`).
 */
export declare class Pictures {
    #private;
    note(id: string, by: Looker, when: string, look: Look): void;
    /** Looks at the target of each view of `ids` that has one, as it was last drawn. */
    read(h: PageHandle, ids: readonly string[], by: Looker, when: string): Promise<void>;
    /** Whether anything has looked at view `id`. */
    has(id: string): boolean;
    /** The views that showed nothing in any picture so far. */
    empty(): string[];
    /** Keeps that view `id` was looked at all the way through its sheet, to the end of its last beat. */
    seenThrough(id: string): void;
    /**
     * A view with a pixel that is no number, and a view that showed nothing at all. The second is said only of one that was looked at with its beats at
     * their end, under reduced motion or by the replay: one that comes in on an input is empty before it. Any other is `untested`.
     */
    failures(): string[];
    /** The views that showed nothing and may still have something to show, one phrase each. */
    untested(): string[];
}
