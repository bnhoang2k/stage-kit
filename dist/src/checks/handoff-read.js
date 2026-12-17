/**
 * Draws hand-off `id` as `a`, then as `b`, and returns the largest difference between the two pictures of the view's target and where it is.
 * The target is read before the finishing pass, so no grain or dither lies between two equal pictures. It runs in the page, so the pictures never cross to the gate.
 * The caller scrolls the view into the window first (`showView`): the first still stops the stage's live loop, so a frame wait after it would never end.
 */
export async function compareStills(h, id, at, a, b) {
    return h.page.evaluate(({ id, at, a, b }) => {
        const stage = window.__stage;
        const take = (s) => {
            if (!stage.handoffStill(id, s.p, s.reverse, s.solo))
                throw new Error(`the page has no hand-off "${id}"`);
            const r = stage.target(at);
            if (!r)
                throw new Error(`view "${at}" has no target to read`);
            return r;
        };
        const x = take(a);
        const y = take(b);
        let max = 0;
        let where = 0;
        for (let i = 0; i < x.data.length; i++) {
            const d = Math.abs(x.data[i] - y.data[i]);
            if (d > max) {
                max = d;
                where = i;
            }
        }
        const px = Math.floor(where / 4);
        return { max, x: px % y.w, y: Math.floor(px / y.w), w: y.w, h: y.h };
    }, { id, at, a, b });
}
