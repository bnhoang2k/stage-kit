/**
 * The pending barrier (`Stage.pending`): async work a seek, or a log the gate feeds, must not outrun. A page registers a promise for work
 * that changes the stage off the page clock (an engine import, a lazily mounted section, an async `create`); a replay that reaches a
 * moment with work pending holds the page clock there until the work settles. Live play never waits: it only counts.
 */
/**
 * A registered work still pending after a replay has held this many frames for it is dropped from the barrier and listed as late: 60 s at
 * 60 Hz. A hang guard, not a tolerance; counted in held frames (the kit reads no wall clock). A proposed value, not a measure.
 */
export const PENDING_LIMIT_FRAMES = 3600;
export function createPending(opts) {
    const limit = opts.limitFrames ?? PENDING_LIMIT_FRAMES;
    const works = new Set();
    const lateList = [];
    const held = () => {
        for (const w of works) {
            if (++w.waited < limit)
                continue;
            works.delete(w);
            lateList.push(w.label);
            console.error(`stage-kit: pending work "${w.label}" did not settle in ${limit} held frames; a replay goes on without it`);
        }
    };
    const drainAll = () => new Promise((resolve) => {
        let clear = 0;
        const poll = () => {
            held();
            clear = works.size === 0 ? clear + 1 : 0;
            if (clear >= 2)
                resolve();
            else
                opts.frame(poll);
        };
        opts.frame(poll);
    });
    return {
        add(work, label) {
            const w = { label, waited: 0 };
            works.add(w);
            const off = () => void works.delete(w);
            Promise.resolve(work).then(off, off);
        },
        count: () => works.size,
        labels: () => [...works].map((w) => w.label),
        late: () => [...lateList],
        held,
        drain: () => (works.size === 0 ? null : drainAll()),
    };
}
