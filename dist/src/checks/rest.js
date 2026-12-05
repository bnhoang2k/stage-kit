import { FRAME_WAIT_MS, playLog, waitFrames } from "./check.js";
import { SCROLL_SETTLE } from "../stage/idle.js";
/** src: motion-kit v0.5.0 `loopStopsAtRest` (`dist/src/gate/kind-gate.js`): "0 rAF callbacks in the second after rest". */
export const REST_WINDOW_MS = 1000;
/** src: motion-kit v0.5.0 `waitForRest` (`dist/src/gate/kind-gate.js`): rest is 3 reads in a row with nothing moving, 50 ms apart. */
const REST_READS = 3;
const READ_MS = 50;
/** Why the page is not at rest now, or null when it is. Also used for the n/a line. */
export function notAtRest(s, documentAnimations) {
    if (s.pending.count > 0)
        return "work is pending";
    if (s.handoffs.some((h) => h.active))
        return "a hand-off runs";
    if (s.pageAnimations > 0 || documentAnimations > 0)
        return "a CSS or script animation runs";
    if (s.playersStill.some((x) => !x))
        return "a page player moves (or has a step hook and no rest())";
    if (s.scrolledAt !== null && s.t - s.scrolledAt <= SCROLL_SETTLE)
        return "the page scrolls";
    for (const v of s.views) {
        if (v.mode === "hold" || v.mode === "park")
            continue;
        if (!v.still)
            return `view "${v.id}"'s beat clock still moves`;
        if (!v.same)
            return `view "${v.id}" answers ${v.restSince !== null ? "rest (it moves on its clock)" : "neither same nor rest"}`;
    }
    return null;
}
/**
 * Fails a page whose stage keeps running frames or drawing once the page is at rest. The page loads (with `--log`, the log plays to its end), the
 * check waits up to 15 s for the stage's facts to say rest (`notAtRest`) on 3 reads in a row, then counts, over the next second, the rAF callbacks
 * the kit runs (through the gate's original `requestAnimationFrame`, which only the kit calls) and the WebGL draw calls. Any is a failure. A page
 * that never comes to rest (a scene that sways on its clock, a run that never ends) has nothing to test: `n/a`, with the first reason.
 */
export const check = {
    name: "rest",
    async run(ctx) {
        const h = await ctx.open();
        try {
            if (ctx.log)
                await playLog(h, ctx.log);
            else
                await waitFrames(h, 3);
            const start = Date.now();
            let quiet = 0;
            let why = "the page has not loaded";
            while (Date.now() - start < FRAME_WAIT_MS) {
                const r = await h.page.evaluate(() => {
                    const w = window;
                    const running = typeof document.getAnimations === "function" ? document.getAnimations().filter((a) => a.playState === "running").length : 0;
                    return { s: w.__stage.state(), running };
                });
                why = notAtRest(r.s, r.running);
                quiet = why === null ? quiet + 1 : 0;
                if (quiet >= REST_READS)
                    break;
                await h.page.waitForTimeout(READ_MS);
            }
            if (quiet < REST_READS)
                return { failures: [], na: `the page did not come to rest within 15 s (${why})` };
            const counted = await h.page.evaluate((ms) => new Promise((resolve) => {
                const w = window;
                const t = w.__stage.state().t;
                let frames = 0;
                let draws = 0;
                const holder = w.__stageOriginals ?? window;
                const raf = holder.requestAnimationFrame;
                holder.requestAnimationFrame = (cb) => raf.call(window, (ts) => {
                    frames++;
                    cb(ts);
                });
                const gl2 = WebGL2RenderingContext.prototype;
                const names = ["drawArrays", "drawElements", "drawArraysInstanced", "drawElementsInstanced", "drawRangeElements", "blitFramebuffer", "clear"];
                const real = names.map((n) => gl2[n]);
                names.forEach((n, i) => {
                    gl2[n] = function (...a) {
                        draws++;
                        return real[i].apply(this, a);
                    };
                });
                setTimeout(() => {
                    holder.requestAnimationFrame = raf;
                    names.forEach((n, i) => (gl2[n] = real[i]));
                    resolve({ frames, draws, t });
                }, ms);
            }), REST_WINDOW_MS);
            if (counted.frames === 0 && counted.draws === 0)
                return { failures: [] };
            return {
                failures: [
                    `rest: the page came to rest at ${counted.t.toFixed(2)} s, and in the second after it the stage ran ${counted.frames} frame${counted.frames === 1 ? "" : "s"} and made ${counted.draws} draw call${counted.draws === 1 ? "" : "s"}; at rest it must run none`,
                ],
            };
        }
        finally {
            await h.close();
        }
    },
};
