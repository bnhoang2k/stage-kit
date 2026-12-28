import type { Check } from "./check.js";
/**
 * Passes when no opaque page element covers a view. The canvas sits behind the page (`z-index: -1`), so any element that paints an opaque
 * background over the visible middle of a view hides the scene.
 *
 * An element is opaque when its background alpha times its opacity is at least 254/255 (a lower value changes no 8-bit pixel by a whole
 * step). An element covers a view when it shows at the middle of the part of the view that shows (the view's box inside the window and inside the
 * ancestors that clip it) and paints above the canvas there. The browser says which elements do, in the order they paint
 * (`document.elementsFromPoint`), so a cover clipped away and one under the canvas count for nothing, however they came to be so. The root's background
 * is behind the canvas, so it never covers; nor does the body's when the root has none (the body's then moves to the root). A placeholder's own
 * background and its children count: they paint over the canvas too. An image, a gradient, a video and a page canvas are not read: only a background colour is.
 *
 * A view the page does not show (its opacity up the tree under 1/255, the least step an 8-bit screen shows, or hidden) has no picture to cover.
 * `tested`: the wanted views that showed, with part of their box in the window and no modal dialog open, at some stop.
 */
export declare const check: Check;
