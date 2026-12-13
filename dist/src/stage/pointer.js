/** The pointers each placeholder holds a capture for, so a seek can let them go. */
const held = new WeakMap();
/** Releases every capture the scene asked for on `el`, and gives the cursor back to the page. */
export function releasePointers(el) {
    for (const id of held.get(el) ?? []) {
        try {
            el.releasePointerCapture(id);
        }
        catch {
            // The pointer is already gone.
        }
    }
    held.delete(el);
    el.style.cursor = "";
}
const KINDS = [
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
export function routePointer(el, route) {
    const off = [];
    for (const [type, kind] of KINDS) {
        const handler = (ev) => {
            const pe = ev;
            const r = el.getBoundingClientRect();
            const e = { kind, x: pe.clientX - r.left, y: pe.clientY - r.top, id: pe.pointerId };
            route.log(e);
            const ans = route.deliver(e);
            if (kind === "leave" || kind === "cancel") {
                // The pointer is gone: the cursor goes back to the page's own unless the scene still names one.
                el.style.cursor = ans?.cursor ?? "";
                return;
            }
            if (ans?.cursor !== undefined)
                el.style.cursor = ans.cursor;
            if (ans?.capture === true) {
                try {
                    el.setPointerCapture(pe.pointerId);
                    held.set(el, (held.get(el) ?? new Set()).add(pe.pointerId));
                }
                catch {
                    // The pointer is no longer active (a synthetic event, or a release in flight): there is nothing to capture.
                }
            }
        };
        el.addEventListener(type, handler);
        off.push(() => el.removeEventListener(type, handler));
    }
    return () => {
        for (const f of off)
            f();
    };
}
