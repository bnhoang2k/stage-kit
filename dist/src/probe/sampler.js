// The in-page frame sampler for the phone probe. It records requestAnimationFrame intervals, counts long tasks, and
// summarizes them. The page clock and the stage do not use it; it only watches.
/** src: the source site's frame-time probe (commit 1cc8568), `DROP_FACTOR`: a dropped frame is an interval over 1.5 x the run's median. */
export const DROP_FACTOR = 1.5;
/** How long hand mode samples, ms. src: the source site's frame-time specs (commit 1cc8568), `SAMPLE_MS`: 10 s of frames. */
export const SAMPLE_MS = 10_000;
/** src: the source site's frame-time spec (commit 1cc8568, header comment): "no long task over 100 ms". The Long Tasks API reports from 50 ms, so the count filters. */
export const LONG_TASK_MS = 100;
/** The window heights now. `visualViewport` is null where the browser has none. */
export function readHeights() {
    return {
        clientHeight: document.documentElement.clientHeight,
        innerHeight: window.innerHeight,
        visualViewport: window.visualViewport ? window.visualViewport.height : null,
    };
}
/** src: the source site's frame-time probe, `sampleFrames`: sort the intervals; p50 = sorted[floor(n / 2)], p95 = sorted[floor(n * 0.95)]. */
function pick(sorted, q) {
    return sorted[Math.floor(sorted.length * q)] ?? 0;
}
/** The largest |change| between two neighbouring scroll positions (CSS px), or 0 with fewer than two. */
export function maxScrollStep(positions) {
    let max = 0;
    for (let i = 1; i < positions.length; i++)
        max = Math.max(max, Math.abs(positions[i] - positions[i - 1]));
    return max;
}
/** Turns rAF intervals (ms) into a result. A frame is dropped when its interval is over DROP_FACTOR x the median (not the mean). */
export function summarize(intervals, ctx = {}, scrolls = []) {
    const sorted = intervals.slice().sort((a, b) => a - b);
    const p50 = pick(sorted, 0.5);
    const p95 = pick(sorted, 0.95);
    const drops = intervals.filter((d) => d > p50 * DROP_FACTOR).length;
    return {
        p50,
        p95,
        dropShare: intervals.length === 0 ? 0 : drops / intervals.length,
        frames: intervals.length,
        maxScrollStep: maxScrollStep(scrolls),
        longTasks: ctx.longTasks ?? 0,
        renderer: ctx.renderer ?? "",
        dpr: ctx.dpr ?? 0,
        scale: ctx.scale ?? 0,
        device: ctx.device ?? "",
        page: ctx.page ?? "",
        at: ctx.at ?? "",
    };
}
/** The limits named in every written result. */
export function limitsFor(source) {
    const limits = ["frame intervals, not GPU time", "one device"];
    if (source === "frame-gap")
        limits.push("long tasks counted as frame gaps over 100 ms: this browser has no Long Tasks API");
    return limits;
}
/** The WebGL renderer name: the unmasked string when the browser gives it, else the plain RENDERER string. */
export function rendererName() {
    const gl = document.createElement("canvas").getContext("webgl2") ?? document.createElement("canvas").getContext("webgl");
    if (!gl)
        return "unknown";
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    return String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
}
/** `env` gives the stage's pixel ratio and render scale at stop time. */
export function createSampler(env) {
    let intervals = [];
    /** The page's scroll position at each sampled frame, for `maxScrollStep`. */
    let scrolls = [];
    let last = 0;
    let raf = 0;
    let startHeights = null;
    let running = false;
    let observed = 0;
    let observer = null;
    const hasObserver = typeof PerformanceObserver !== "undefined" && (PerformanceObserver.supportedEntryTypes ?? []).includes("longtask");
    const source = hasObserver ? "observer" : "frame-gap";
    const tick = (now) => {
        if (!running)
            return;
        if (last)
            intervals.push(now - last);
        scrolls.push(window.scrollY);
        last = now;
        raf = requestAnimationFrame(tick); // motion-kit:not-motion
    };
    return {
        start() {
            startHeights = readHeights();
            intervals = [];
            scrolls = [];
            last = 0;
            observed = 0;
            running = true;
            if (hasObserver) {
                observer = new PerformanceObserver((list) => {
                    for (const e of list.getEntries())
                        if (e.duration > LONG_TASK_MS)
                            observed++;
                });
                observer.observe({ type: "longtask" });
            }
            raf = requestAnimationFrame(tick); // motion-kit:not-motion
        },
        stop() {
            running = false;
            cancelAnimationFrame(raf);
            for (const e of observer?.takeRecords() ?? [])
                if (e.duration > LONG_TASK_MS)
                    observed++;
            observer?.disconnect();
            observer = null;
            const e = env();
            const heights = { start: startHeights ?? readHeights(), end: readHeights() };
            const r = summarize(intervals, {
                longTasks: hasObserver ? observed : intervals.filter((d) => d > LONG_TASK_MS).length,
                renderer: rendererName(),
                dpr: e.dpr,
                scale: e.scale,
                device: navigator.userAgent,
                page: location.pathname,
                at: new Date().toISOString(), // motion-kit:not-motion
            }, scrolls);
            return { ...r, heights };
        },
        get longTaskSource() {
            return source;
        },
    };
}
