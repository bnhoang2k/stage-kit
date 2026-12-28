import type { StagePointer } from "../types.js";

/** What a scene's `pointer` may answer. */
export type PointerAnswer = { capture?: boolean; cursor?: string } | void;

export type PointerRoute = {
  /** The view's scene, called inside the stage's guarded span. Null while the scene is not ready. */
  deliver(e: StagePointer): PointerAnswer | null;
  /** Every event, delivered or not, in the view's coordinates, goes to the stage's input sink. */
  log(e: StagePointer): void;
};

/** The pointers each placeholder holds a capture for, so a seek or a dispose can let them go. */
const held = new WeakMap<HTMLElement, Set<number>>();

/** The placeholders that show a cursor their scene asked for. On any other one an inline cursor is the page's own, and stays. */
const pointed = new WeakSet<HTMLElement>();

/** Puts the scene's cursor on `el`, or with none takes the scene's own away again. */
function setCursor(el: HTMLElement, cursor: string | undefined): void {
  if (cursor) {
    el.style.cursor = cursor;
    pointed.add(el);
  } else if (pointed.delete(el)) el.style.cursor = "";
}

/** Releases every capture the scene asked for on `el`, and gives the cursor back to the page: for a seek, and for a view that is gone. */
export function releasePointers(el: HTMLElement): void {
  for (const id of held.get(el) ?? []) {
    try {
      el.releasePointerCapture(id);
    } catch {
      // The pointer is already gone.
    }
  }
  held.delete(el);
  setCursor(el, undefined);
}

const KINDS: [string, StagePointer["kind"]][] = [
  ["pointermove", "move"],
  ["pointerdown", "down"],
  ["pointerup", "up"],
  ["pointerleave", "leave"],
  ["pointercancel", "cancel"],
];

/**
 * Listens on a placeholder and passes pointer events to its scene in the placeholder's own coordinates (CSS px from its top-left).
 * The scene's cursor goes on the placeholder; a capture request goes through `setPointerCapture`. The placeholder's
 * `touch-action` is never touched, so a page that scrolls under a finger keeps scrolling.
 * Returns the function that removes the listeners.
 */
export function routePointer(el: HTMLElement, route: PointerRoute): () => void {
  const off: (() => void)[] = [];
  for (const [type, kind] of KINDS) {
    const handler = (ev: Event): void => {
      const pe = ev as PointerEvent;
      const r = el.getBoundingClientRect();
      const e: StagePointer = { kind, x: pe.clientX - r.left, y: pe.clientY - r.top, id: pe.pointerId };
      route.log(e);
      const ans = route.deliver(e);
      if (kind === "leave" || kind === "cancel") {
        // The pointer is gone: the cursor goes back to the page's own unless the scene still names one.
        setCursor(el, ans?.cursor);
        return;
      }
      if (ans?.cursor !== undefined) setCursor(el, ans.cursor);
      if (ans?.capture === true) {
        try {
          el.setPointerCapture(pe.pointerId);
          held.set(el, (held.get(el) ?? new Set<number>()).add(pe.pointerId));
        } catch {
          // The pointer is no longer active (a synthetic event, or a release in flight): there is nothing to capture.
        }
      }
    };
    el.addEventListener(type, handler);
    off.push(() => el.removeEventListener(type, handler));
  }
  return () => {
    for (const f of off) f();
  };
}
