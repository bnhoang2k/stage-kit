/** A shot list. The shots must be in order, each later than the one before. */
export function createShots(list) {
    if (list.length === 0)
        throw new Error("stage-kit: createShots needs at least one shot");
    list.forEach((s, i) => {
        if (!Number.isFinite(s.from))
            throw new Error(`stage-kit: shot "${s.id}" starts at ${s.from}`);
        if (i > 0 && !(s.from > list[i - 1].from))
            throw new Error(`stage-kit: shot "${s.id}" starts at ${s.from}, not after "${list[i - 1].id}" (${list[i - 1].from})`);
    });
    const index = (t) => {
        let i = list.length - 1;
        while (i > 0 && t < list[i].from)
            i--;
        return i;
    };
    return {
        at: (t) => list[index(t)],
        span: (t) => {
            const i = index(t);
            return [list[i].from, list[i + 1]?.from ?? Infinity];
        },
        cuts: list.slice(1).map((s) => s.from),
    };
}
const TAPS = 4;
/**
 * A camera operator's view of a moving thing: `path` averaged over `window` seconds either side, so the camera flies along with it and does not copy its
 * every tremble. `lag` puts it that many seconds behind. `within` keeps it to a stretch of the path, so it does not start turning toward what comes next.
 */
export function trail(path, window, opts = {}) {
    const [lo, hi] = opts.within ?? [-Infinity, Infinity];
    const lag = opts.lag ?? 0;
    return (t) => {
        const out = [0, 0, 0];
        for (let i = 1 - TAPS; i < TAPS; i++) {
            const w = (TAPS - Math.abs(i)) / (TAPS * TAPS);
            const p = path(Math.min(Math.max(t - lag + (i * window) / (TAPS - 1), lo), hi));
            for (let j = 0; j < 3; j++)
                out[j] = out[j] + w * p[j];
        }
        return out;
    };
}
/** A hand-held camera's sway: up to about `amount` each way on each axis, slow, never repeating within a minute. `seed` gives each shot its own. */
export function sway(t, amount, seed = 0) {
    const s = (a, b, k) => amount * (0.68 * Math.sin(a * t + k + seed * 1.7) + 0.32 * Math.sin(b * t + 2.1 * k + seed * 2.9));
    return [s(1.71, 4.13, 0.4), s(1.33, 3.67, 2.2), s(1.09, 2.91, 4.1)];
}
/**
 * Puts a camera where a framing says. It needs a camera with no parent, or one whose parent stands at the origin, and a framing with a field of view:
 * one camera plays every shot, so a shot without one would show the zoom of whichever shot came before it. `{ fov: 40, ...shot }` gives a default.
 */
export function aimCamera(camera, f) {
    if (!Number.isFinite(f.fov))
        throw new TypeError("stage-kit: aimCamera needs the framing's fov, in degrees");
    camera.position.set(...f.eye);
    camera.lookAt(...f.look);
    if (f.roll)
        camera.rotateZ(f.roll);
    if (camera.fov !== f.fov) {
        camera.fov = f.fov;
        camera.updateProjectionMatrix();
    }
    camera.updateMatrixWorld();
}
