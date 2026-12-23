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
            let last = w.__stage.state().t;
            let lastAt = performance.now();
            const tick = () => {
                try {
                    const s = w.__stage.state();
                    const fresh = s.t !== last;
                    if (fresh || (s.pending?.count ?? 0) > 0)
                        lastAt = performance.now();
                    last = s.t;
                    const out = look({ s, fresh });
                    if (out !== undefined)
                        return resolve(out);
                    if (performance.now() - lastAt > limit)
                        return resolve("stalled");
                    raf(tick);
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
        scrollAt: (y) => scrollTo({ top: y, behavior: "instant" }),
    };
});
