/**
 * The flags a page's query string turns on. `?headless` and `?seek` switch parking, warm-up and the resolution governor off, so a
 * test sees a frame that depends on nothing but the clock. `?live-sched` (with `?stage-test`) turns the three back on, for the tests
 * of those three.
 */
export function readFlags(search) {
    const q = new URLSearchParams(search);
    return { stageTest: q.has("stage-test"), seek: q.has("seek"), headless: q.has("headless"), liveSched: q.has("live-sched") };
}
const stageHooks = (host) => ({
    probe: host.probe,
    /** Resolves once the seek has drawn: at once when no work is pending, later when it held at the pending barrier. */
    seek: (ms) => host.seek(ms),
    /**
     * Forward only: goes on from the last seek or step and draws once at `ms`, so a film of N frames costs N short runs, not N replays from 0.
     * The frame equals the one `seek(ms)` draws. A time behind the page rejects; after anything that is not a seek (a still, a fed event) or
     * a step that was not a whole 1/60 s one, it replays from 0 as `seek` does.
     */
    stepTo: (ms) => host.stepTo(ms),
    /** The renderer's program count now. It only grows: a recorder reads it to see which frames compile a shader. */
    programs: () => host.programs(),
    /** The film's state now: "video", "live", "video-final" or "off". A test, seek or headless page runs no film, so it reads "off". */
    film: () => host.film(),
    seekScene: (sceneId, beat, t) => host.seekScene(sceneId, beat, t),
    /** Holds hand-off `id` at progress `p` (a reverse run at its own progress `p`), or with null lets it go on. */
    handoff: (id, p, reverse = false) => host.handoff(id, p, reverse),
    /** Loads an input log. The next `seek(ms)` replays it. */
    input: (events) => host.input(events),
    /** Plays events into the live page now, as the viewer would have: a pointer event to its view, a navigation to its clock. The probe walk uses it. */
    feed: (events) => host.feed(events),
    /** On: the live loop holds the page clock while work is pending (Stage.pending), so a fed log meets the work at its logged moment. The gate's `playLog` turns it on. */
    hold: (on) => host.hold(on),
    /** The events recorded so far (or loaded), a copy. */
    log: () => [...host.log()],
    state: () => host.state(),
    /** The count of live frames the stage has run. Cheap: a recorder reads it every frame. */
    frames: () => host.frames(),
    /** The id of the view whose scene call is running now, or null. The gate's `no-screen-writes` asks it at every draw call. */
    inScene: () => host.inScene(),
    /** The placeholder element of view `id`. The gate's `swim` compares its box with the drawn one. */
    element: (id) => host.element(id),
    /**
     * Halts the live loop, holds hand-off `id` at progress `p` (reverse: a reverse run at its own progress `p`; `solo` 0 or 1: that side copied
     * through, not the hand-off's render) and draws one frame with the grain seeded from the run's progress. The gate's `endpoint-identity` and
     * `reverse-mirror` read the view's target after it, and `record --handoff` photographs it.
     */
    handoffStill: (id, p, reverse = false, solo = null) => host.handoffStill(id, p, reverse, solo),
    /** The view's target before the finishing pass: `{ w, h, float, data }`, RGBA per pixel from the bottom row up. The gate's `hdr-headroom`, `scrub-symmetry` and `reduced-collapse` read it. */
    target: (id) => host.target(id),
    /** On: each draw of a lens (`createLens`) is timed on the graphics card. False when the browser has no timer for it, or draws in software. Off throws away times not read. */
    lensTiming: (on) => host.lensTiming(on),
    /**
     * Each lens draw's time on the graphics card as `{ view, ms }`, `view` the one whose lens it was, in the order they were drawn, since the timing
     * went on or the last call. It waits for the card. A lens drawn inside another lens's `join` has no time of its own: the outer one's holds it.
     * While the timing is on the card finishes its other work before and after each lens, so a time holds the lens alone, and the page runs slower.
     * A draw whose time the driver marks as wrong, one that threw and one lost with the context are left out.
     */
    lensTimes: () => host.lensTimes(),
    /** The elements the stage writes to through page bindings. The gate's `page-seek` reads their computed style; every other element's CSS is the page's own. */
    bound: () => host.bound(),
    /** The bound elements whose CSS runs on the page clock. Seek-twice reads their animations after a seek and fails one that still runs on its own clock. */
    clocked: () => host.clocked(),
});
/**
 * Puts the test hooks on `win`. Under `?stage-test`: `__stage`. Under `?seek`: `__seek` and `__state`, motion-kit's
 * fixed-clock contract (`window.__seek(ms)` is `seek(ms)` with an empty log). Returns the function that takes them off.
 */
export function installHooks(host, flags, win) {
    const w = win;
    const put = [];
    const set = (name, value) => {
        w[name] = value;
        put.push(name);
    };
    if (flags.stageTest) {
        set("__stage", stageHooks(host));
    }
    if (flags.seek) {
        set("__seek", (ms) => host.seek(ms, []));
        set("__state", () => host.seekState());
    }
    return () => {
        for (const name of put)
            delete w[name];
    };
}
