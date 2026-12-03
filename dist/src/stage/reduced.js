// How reduced motion is read. src: the source site's motion kit at commit 1cc8568: the OS media query
// `(prefers-reduced-motion: reduce)`, or `<html data-motion="reduced">` forcing it on; both live.
const QUERY = "(prefers-reduced-motion: reduce)";
/** True when the OS asks for reduced motion, or `<html data-motion="reduced">` forces it. */
export function isReduced() {
    if (typeof window === "undefined")
        return false;
    if (document.documentElement.dataset["motion"] === "reduced")
        return true;
    return typeof window.matchMedia === "function" && window.matchMedia(QUERY).matches;
}
/** Calls `onChange` each time the reading changes, after the call, never for the reading at the start. Returns the stop function. */
export function watchReduced(onChange) {
    let last = isReduced();
    const check = () => {
        const now = isReduced();
        if (now === last)
            return;
        last = now;
        onChange(now);
    };
    const mq = typeof window.matchMedia === "function" ? window.matchMedia(QUERY) : null;
    mq?.addEventListener("change", check);
    const mo = new MutationObserver(check);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-motion"] });
    return () => {
        mq?.removeEventListener("change", check);
        mo.disconnect();
    };
}
