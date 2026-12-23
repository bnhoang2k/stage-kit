/**
 * Passes when no opaque page element covers a view. The canvas sits behind the page (`z-index: -1`), so any element that paints an opaque
 * background over the visible middle of a view hides the scene.
 *
 * An element is opaque when its background alpha times its opacity is at least 254/255 (a lower value changes no 8-bit pixel by a whole
 * step). An element covers a view when its box holds the middle of the part of the view's box that is in the window. The root's background
 * is behind the canvas, so it never covers; nor does the body's when the root has none (the body's then moves to the root). An element with
 * a negative `z-index` paints under the canvas. A placeholder's own background and its children count: they paint over the canvas too.
 * `tested`: the wanted views with part of their box in the window at some stop.
 */
export const check = {
    name: "occluded",
    subject: "view",
    async run(ctx) {
        const found = new Map();
        const tested = new Set();
        await ctx.walk(async (h) => {
            const { out: hits, looked } = await h.page.evaluate((only) => {
                const stage = window.__stage;
                const out = [];
                const looked = [];
                // The alpha of any colour function: after the `/` (a number or a percent), or the fourth part of the comma form (rgba, hsla).
                const alpha = (color) => {
                    const c = color.trim();
                    if (c === "transparent")
                        return 0;
                    const m = /\((.*)\)$/.exec(c);
                    if (!m)
                        return 1;
                    const body = m[1] ?? "";
                    const slash = body.lastIndexOf("/");
                    const text = slash >= 0 ? body.slice(slash + 1).trim() : (body.split(",")[3] ?? "").trim();
                    if (text === "")
                        return 1;
                    const v = parseFloat(text);
                    return Number.isFinite(v) ? (text.endsWith("%") ? v / 100 : v) : 1;
                };
                const root = document.documentElement;
                const rootBg = alpha(getComputedStyle(root).backgroundColor);
                const describe = (el) => el.tagName.toLowerCase() + (el.id ? "#" + el.id : "") + (typeof el.className === "string" && el.className ? "." + el.className.trim().split(/\s+/).join(".") : "");
                for (const v of stage.state().views) {
                    if (!v.box || (only && !only.includes(v.id)))
                        continue;
                    const x0 = Math.max(v.box.x, 0);
                    const y0 = Math.max(v.box.y, 0);
                    const x1 = Math.min(v.box.x + v.box.w, innerWidth);
                    const y1 = Math.min(v.box.y + v.box.h, innerHeight);
                    if (!(x1 > x0 && y1 > y0))
                        continue;
                    looked.push(v.id);
                    const cx = (x0 + x1) / 2;
                    const cy = (y0 + y1) / 2;
                    for (const el of document.body.querySelectorAll("*")) {
                        if (el === document.body || el === root)
                            continue;
                        if (el instanceof HTMLCanvasElement && getComputedStyle(el).zIndex === "-1")
                            continue;
                        const cs = getComputedStyle(el);
                        if (cs.display === "none" || cs.visibility === "hidden")
                            continue;
                        if (cs.zIndex !== "auto" && Number(cs.zIndex) < 0)
                            continue;
                        let opacity = 1;
                        for (let n = el; n; n = n.parentElement)
                            opacity *= parseFloat(getComputedStyle(n).opacity);
                        if (alpha(cs.backgroundColor) * opacity < 254 / 255)
                            continue;
                        const r = el.getBoundingClientRect();
                        if (cx >= r.left && cx <= r.right && cy >= r.top && cy <= r.bottom)
                            out.push({ view: v.id, by: describe(el) });
                    }
                    // The body paints its own background only when the root has one (otherwise it moves to the root).
                    const bodyCs = getComputedStyle(document.body);
                    if (rootBg > 0 && alpha(bodyCs.backgroundColor) >= 254 / 255) {
                        const r = document.body.getBoundingClientRect();
                        if (cx >= r.left && cx <= r.right && cy >= r.top && cy <= r.bottom)
                            out.push({ view: v.id, by: "body" });
                    }
                }
                return { out, looked };
            }, ctx.views);
            for (const id of looked)
                tested.add(id);
            for (const e of hits)
                found.set(`${e.view}\u0000${e.by}`, e.by);
        });
        return {
            failures: [...found].map(([key, by]) => `occluded: ${by} paints an opaque background over view "${key.split("\u0000")[0]}"`),
            tested: [...tested],
        };
    },
};
