/** The scene id in `?scene=<id>`, or null when the page is not in solo mode. */
export function readSolo(search) {
    const v = new URLSearchParams(search).get("scene");
    return v === null || v === "" ? null : v;
}
/**
 * The solo page: the window shows the scene's placeholder and the canvas (which stands outside the body), nothing else. Every other child of the body is hidden, the
 * placeholder is fixed to the whole window, and the page cannot scroll.
 */
const SOLO_CSS = [
    "html,body{margin:0!important;padding:0!important;height:100%!important;overflow:hidden!important}",
    "body>*:not([data-stage-solo]){display:none!important}",
    "[data-stage-solo]{position:fixed!important;inset:0!important;display:block!important;width:100%!important;height:100%!important;margin:0!important;padding:0!important;border:0!important;border-radius:0!important;transform:none!important;opacity:1!important;clip-path:none!important;overflow:visible!important}",
].join("");
/**
 * Puts the placeholder `el` alone in the window. It moves `el` to the end of the body (no ancestor can then clip, fade or move it) and puts it
 * back where it was when the returned function runs.
 */
export function enterSolo(el) {
    const doc = el.ownerDocument;
    const style = doc.createElement("style");
    style.textContent = SOLO_CSS;
    doc.head.appendChild(style);
    const parent = el.parentNode;
    const next = el.nextSibling;
    el.setAttribute("data-stage-solo", "");
    doc.body.appendChild(el);
    doc.defaultView?.scrollTo(0, 0);
    return () => {
        el.removeAttribute("data-stage-solo");
        if (parent)
            parent.insertBefore(el, next);
        style.remove();
    };
}
