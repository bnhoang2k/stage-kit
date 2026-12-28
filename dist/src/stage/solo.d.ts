/** The scene id in `?scene=<id>`, or null when the page is not in solo mode. */
export declare function readSolo(search: string): string | null;
/**
 * Puts the placeholder `el` alone in the window. It moves `el` to the end of the body (no ancestor can then clip, fade or move it) and puts it
 * back where it was when the returned function runs.
 */
export declare function enterSolo(el: HTMLElement): () => void;
