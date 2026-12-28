/**
 * Puts the driver on the page (once; a second call does nothing). Every check that watches live frames goes through it, so the rules for a stalled
 * stage, a held clock and a scroll are written once.
 */
export const drive = (h) => h.page.evaluate(() => {
    const w = window;
    if (w.__gate)
        return;
    w.__gate = {
        eachFrame: (limit, look, now = false) => new Promise((resolve, reject) => {
            const raf = w.__stageOriginals?.requestAnimationFrame ?? requestAnimationFrame.bind(window);
            const later = w.__stageOriginals?.setTimeout ?? setTimeout.bind(window);
            let last = w.__stage.state().t;
            let drawn = w.__stage.frames();
            let lastAt = performance.now();
            const tick = () => {
                try {
                    const s = w.__stage.state();
                    const n = w.__stage.frames();
                    const moved = s.t !== last;
                    // Both: under the `hold` hook a screen faster than 60 Hz has frames with no step in them, which move no clock and draw nothing.
                    const fresh = s.asleep || (moved && n !== drawn);
                    if (moved || (s.pending?.count ?? 0) > 0)
                        lastAt = performance.now();
                    last = s.t;
                    drawn = n;
                    const out = look({ s, fresh });
                    if (out !== undefined)
                        return resolve(out);
                    if (performance.now() - lastAt > limit)
                        return resolve("stalled");
                    if (fresh)
                        raf(tick);
                    else
                        later(() => raf(tick), 0);
                }
                catch (e) {
                    reject(e);
                }
            };
            if (now)
                tick();
            else
                raf(tick);
        }),
        look: ({ w, h, data }) => {
            let holes = 0;
            let first = 0;
            let ink = false;
            for (let i = 0; i < data.length; i += 4) {
                const sum = data[i] + data[i + 1] + data[i + 2] + data[i + 3];
                // A finite sum has four finite parts: none is over 65504, the most a target holds.
                if (!Number.isFinite(sum)) {
                    if (holes++ === 0)
                        first = i / 4;
                }
                else if (!ink)
                    for (let c = 0; c < 4; c++)
                        if (data[i + c] > 1 / 255)
                            ink = true;
            }
            return { pixels: w * h, holes, x: first % w, y: Math.floor(first / w), ink: ink || holes > 0 };
        },
        compare: (a, b) => {
            if (a.w !== b.w || a.h !== b.h || a.data.length === 0)
                return { max: Infinity, x: 0, y: 0 };
            let max = 0;
            let where = 0;
            for (let i = 0; i < a.data.length; i++) {
                const p = a.data[i];
                const q = b.data[i];
                const d = Number.isFinite(p) && Number.isFinite(q) ? Math.abs(p - q) : Number.isFinite(p) === Number.isFinite(q) ? 0 : Infinity;
                if (d > max) {
                    max = d;
                    where = i;
                }
            }
            const px = Math.floor(where / 4);
            return { max, x: px % a.w, y: Math.floor(px / a.w) };
        },
        scrollAt: (y) => scrollTo({ top: y, behavior: "instant" }),
    };
});
