import type { Check } from "./check.js";
/**
 * Passes when no opaque page element covers a view. The canvas sits behind the page (`z-index: -1`), so any element that paints an opaque
 * background over the visible middle of a view hides the scene.
 *
 * An element is opaque when its background alpha times its opacity is at least 254/255 (a lower value changes no 8-bit pixel by a whole
 * step). An element covers a view when its box holds the middle of the part of the view's box that is in the window. The root's background
 * is behind the canvas, so it never covers; nor does the body's when the root has none (the body's then moves to the root). An element with
 * a negative `z-index` paints under the canvas. A placeholder's own background and its children count: they paint over the canvas too.
 * `tested`: the wanted views with part of their box in the window at some stop.
 */
export declare const check: Check;
