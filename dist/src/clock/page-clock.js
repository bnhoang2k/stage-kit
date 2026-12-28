/**
 * Longest step one frame may advance, seconds: 50 ms, about three frames at 60 Hz. One slow frame then moves the scene by at most this much, and a
 * seeked page on this clock stays inside motion-kit's one-frame gap budget.
 */
export const MAX_DT = 0.05;
/** Fixed step for seeked or stepped playback, seconds. src: 60 Hz display frame, 1/60 s. */
export const STEP = 1 / 60;
export function createPageClock() {
    let t = 0;
    let held = false;
    return {
        get t() {
            return t;
        },
        get following() {
            return held;
        },
        advance(realDt) {
            const dt = Math.min(MAX_DT, Math.max(0, realDt));
            if (!held)
                t += dt;
            return dt;
        },
        set(next) {
            t = next;
        },
        follow(seconds) {
            held = seconds !== null;
            if (seconds !== null)
                t = seconds;
        },
    };
}
