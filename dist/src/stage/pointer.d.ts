import type { StagePointer } from "../types.js";
/** What a scene's `pointer` may answer. */
export type PointerAnswer = {
    capture?: boolean;
    cursor?: string;
} | void;
export type PointerRoute = {
    /** The view's scene, called inside the stage's guarded span. Null while the scene is not ready. */
    deliver(e: StagePointer): PointerAnswer | null;
    /** Every event, delivered or not, in the view's coordinates, goes to the stage's input sink. */
    log(e: StagePointer): void;
};
/** Releases every capture the scene asked for on `el`, and gives the cursor back to the page: for a seek, and for a view that is gone. */
export declare function releasePointers(el: HTMLElement): void;
/**
 * Listens on a placeholder and passes pointer events to its scene in the placeholder's own coordinates (CSS px from its top-left).
 * The scene's cursor goes on the placeholder; a capture request goes through `setPointerCapture`. The placeholder's
 * `touch-action` is never touched, so a page that scrolls under a finger keeps scrolling.
 * Returns the function that removes the listeners.
 */
export declare function routePointer(el: HTMLElement, route: PointerRoute): () => void;
