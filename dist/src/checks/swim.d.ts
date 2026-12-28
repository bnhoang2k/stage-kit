import type { Check } from "./check.js";
/**
 * Passes when every drawn cutout equals its placeholder's box, opacity, radius and clip in the same frame (the box, radius and clip within
 * 1 px, the opacity within 1/255), while the page scrolls and while any CSS or web animation moves a placeholder. The check scrolls the page top
 * to bottom in small steps, one per frame. After each stage frame it reads what the stage drew from `state()` and reads the placeholder fresh,
 * through `Element.prototype` and `computedStyleMap` (a page that patched the element's own method or `getComputedStyle` does not fool it). Each
 * look comes after the stage's own frame (`eachFrame`), so both are of one frame; while the stage sleeps, its last drawn box must still be right. With `--log`, each stop (`stops`) gets a fresh page that plays the
 * log to it first. `tested`: the wanted views sampled in the window.
 */
export declare const check: Check;
