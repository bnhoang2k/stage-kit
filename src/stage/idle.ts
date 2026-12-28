/**
 * What wakes a sleeping stage. The stage sleeps when nothing on the page can change its picture (stage.ts, `quiet`). While it sleeps it reads no
 * box, so anything that can move or resize a placeholder, or change what it shows, must wake it.
 *
 * Why events and not a poll: a `ResizeObserver` sees a size change but not a move, and an `IntersectionObserver` fires only when a threshold is
 * crossed, so neither alone can follow a box. A box moves or changes only through a scroll (any scroller: the listener captures), a window
 * resize, a DOM or style change (a `MutationObserver` on the whole document), a CSS transition or animation starting or ending, a font or image
 * load, or a pointer or focus state change (`:hover`, `:focus` styles). Each of those wakes the stage, and a `ResizeObserver` on every
 * placeholder and on the root adds size changes no mutation names (a container query, a font swap). While a CSS or script animation runs over a
 * placeholder, the stage stays awake on its own (`movingOver`), since a running animation fires no event per frame.
 *
 * Not seen: a script animation (`el.animate`) started while the stage sleeps, which fires no event. A page that starts one over a view starts it
 * from a stage flag or a binding, which wakes the stage.
 */
export type WakeWatch = {
  /** Watches placeholder `el` for size changes. Returns the remover. */
  observe(el: Element): () => void;
  /** Drops the DOM changes made since the last call: the stage's own writes inside a frame (bindings, the canvas's place) wake nothing. */
  drop(): void;
  dispose(): void;
};

/**
 * Page seconds the page counts as scrolling after the last frame that read a new scroll position. While it scrolls, a view in the margin band
 * only draws every frame; once it is still for this long, such a view keeps its picture (a deliberate choice: draw only
 * while scrolling). The value is a proposal, not a measure: the probes record no per-frame scroll trace. It covers a frame in one
 * gesture that reads no move (a finger held still a moment) and costs at most this long of margin draws after a flick ends. The stage stays
 * awake while the page scrolls, so the gate's `rest` check reads it too. Here, not in stage.ts, so the gate (in node) can import it.
 */
export const SCROLL_SETTLE = 0.25;

/**
 * How many live frames in a row must find the page quiet before the stage sleeps. A frame reads the page before what it runs has written to it: what
 * `StageOptions.commit` puts on the page lands after the frame, and `drop` takes it for the frame's own. The second frame reads what the first left.
 */
export const QUIET_FRAMES = 2;

/** Window and document events that may move or restyle a placeholder. Capture, so a scroll inside any element and a non-bubbling `load` count. */
const EVENTS = ["scroll", "resize", "transitionrun", "transitionend", "transitioncancel", "animationstart", "animationend", "animationcancel", "load", "pointerover", "pointerout", "focusin", "focusout"] as const;

/**
 * Calls `wake` on every change that may move or restyle a placeholder. `own` says whether a DOM node is the stage's own (its canvas shell):
 * a change there wakes nothing.
 */
export function watchWake(wake: () => void, own: (n: Node) => boolean): WakeWatch {
  const opts: AddEventListenerOptions = { capture: true, passive: true };
  for (const type of EVENTS) window.addEventListener(type, wake, opts);
  const fonts = typeof document !== "undefined" ? document.fonts : undefined;
  fonts?.addEventListener?.("loadingdone", wake);

  const mo =
    typeof MutationObserver !== "undefined"
      ? new MutationObserver((records) => {
          if (records.some((r) => !own(r.target))) wake();
        })
      : null;
  mo?.observe(document.documentElement, { subtree: true, attributes: true, childList: true, characterData: true });

  const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => wake()) : null;
  ro?.observe(document.documentElement);

  return {
    observe(el) {
      ro?.observe(el);
      return () => ro?.unobserve(el);
    },
    drop() {
      mo?.takeRecords();
    },
    dispose() {
      for (const type of EVENTS) window.removeEventListener(type, wake, opts);
      fonts?.removeEventListener?.("loadingdone", wake);
      mo?.disconnect();
      ro?.disconnect();
    },
  };
}

/**
 * True while an animation that may move or restyle one of `els` runs on the document's own clock (not one the stage adopted and paused): a
 * running animation on a placeholder or an ancestor of one, or any running animation that ends (a finite one may change layout around a
 * view and stops on its own). An endless animation that is not over a placeholder (a spinner elsewhere) does not keep the stage awake.
 */
export function movingOver(els: readonly Element[]): boolean {
  if (typeof document === "undefined" || typeof document.getAnimations !== "function") return false;
  for (const a of document.getAnimations()) {
    if (a.playState !== "running") continue;
    const target = (a.effect as KeyframeEffect | null)?.target ?? null;
    if (target && els.some((el) => target.contains(el))) return true;
    const end = a.effect?.getComputedTiming().endTime;
    if (typeof end === "number" && Number.isFinite(end)) return true;
  }
  return false;
}
