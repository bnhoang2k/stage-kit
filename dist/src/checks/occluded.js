/**
 * Passes when no opaque page element covers a view. The canvas sits behind the page (`z-index: -1`), so any element that paints an opaque
 * background over the visible middle of a view hides the scene.
 *
 * An element is opaque when its background alpha times its opacity is at least 254/255 (a lower value changes no 8-bit pixel by a whole
 * step). An element covers a view when it shows at the middle of the part of the view that shows (the view's box inside the window and inside the
 * ancestors that clip it) and paints above the canvas there. The browser says which elements do, in the order they paint
 * (`document.elementsFromPoint`), so a cover clipped away and one under the canvas count for nothing, however they came to be so. The root's background
 * is behind the canvas, so it never covers; nor does the body's when the root has none (the body's then moves to the root). A placeholder's own
 * background and its children count: they paint over the canvas too. An image, a gradient, a video and a page canvas are not read: only a background colour is.
 *
 * A view the page does not show (its opacity up the tree under 1/255, the least step an 8-bit screen shows, or hidden) has no picture to cover.
 * `tested`: the wanted views that showed, with part of their box in the window and no modal dialog open, at some stop.
 */
export const check = {
    name: "occluded",
    subject: "view",
    watch(ctx) {
        const found = new Map();
        const tested = new Set();
        return {
            async visit({ read }) {
                const { out: hits, looked } = await read((only) => {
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
                    // An element no pointer reaches is left out of the browser's list, and most overlays are such: each takes the pointer for the time of the read.
                    // Not through the DOM, so no observer of the page or the stage hears of it.
                    const reach = new CSSStyleSheet();
                    reach.replaceSync("* { pointer-events: auto !important; }");
                    // A copy: the document's own list is live, and would hold the added sheet too.
                    const sheets = [...document.adoptedStyleSheets];
                    document.adoptedStyleSheets = [...sheets, reach];
                    // The page's own `!important` wins over that, and only a style on the element beats it.
                    const firm = [];
                    for (const el of document.querySelectorAll("*")) {
                        if (getComputedStyle(el).pointerEvents !== "none")
                            continue;
                        firm.push({ el, bare: !el.hasAttribute("style"), value: el.style.getPropertyValue("pointer-events"), priority: el.style.getPropertyPriority("pointer-events") });
                        el.style.setProperty("pointer-events", "auto", "important");
                    }
                    // An inert one is left out too, and only its attribute undoes that.
                    const inert = [...document.querySelectorAll("[inert]")];
                    for (const el of inert)
                        el.inert = false;
                    const modal = document.querySelector("dialog:modal") !== null;
                    try {
                        for (const v of stage.state().views) {
                            if (!v.box || !v.drawn || !v.cut || v.cut.opacity < 1 / 255 || (only && !only.includes(v.id)))
                                continue;
                            const clip = v.cut.clip ?? v.box;
                            const x0 = Math.max(v.box.x, clip.x, 0);
                            const y0 = Math.max(v.box.y, clip.y, 0);
                            const x1 = Math.min(v.box.x + v.box.w, clip.x + clip.w, innerWidth);
                            const y1 = Math.min(v.box.y + v.box.h, clip.y + clip.h, innerHeight);
                            if (!(x1 > x0 && y1 > y0))
                                continue;
                            const x = (x0 + x1) / 2;
                            const y = (y0 + y1) / 2;
                            let covered = false;
                            for (const el of document.elementsFromPoint(x, y)) {
                                // From the top down: what follows the stage's canvas is painted under it.
                                if (el.closest("[data-stage-kit]"))
                                    break;
                                // The body paints its own background only when the root has one (otherwise it moves to the root).
                                if (el === root || (el === document.body && !(rootBg > 0)))
                                    continue;
                                // A pseudo-element is listed as its element, which may stand elsewhere: a link stretched over a card, the backdrop of a dialog.
                                const r = el.getBoundingClientRect();
                                if (!(x >= r.left && x <= r.right && y >= r.top && y <= r.bottom))
                                    continue;
                                let opacity = 1;
                                for (let n = el; n; n = n.parentElement)
                                    opacity *= parseFloat(getComputedStyle(n).opacity);
                                if (alpha(getComputedStyle(el).backgroundColor) * opacity < 254 / 255)
                                    continue;
                                covered = true;
                                out.push({ view: v.id, by: describe(el) });
                            }
                            // Behind an open modal dialog the browser lists nothing, and no style or attribute undoes that: only a cover in the dialog is known.
                            if (covered || !modal)
                                looked.push(v.id);
                        }
                    }
                    finally {
                        for (const el of inert)
                            el.inert = true;
                        for (const { el, bare, value, priority } of firm) {
                            if (value === "")
                                el.style.removeProperty("pointer-events");
                            else
                                el.style.setProperty("pointer-events", value, priority);
                            // Asked first: Chromium writes the attribute late, and one not yet written would come back empty after the removal.
                            if (bare && el.hasAttribute("style"))
                                el.removeAttribute("style");
                        }
                        document.adoptedStyleSheets = sheets;
                    }
                    return { out, looked };
                }, ctx.views);
                for (const id of looked)
                    tested.add(id);
                for (const e of hits)
                    found.set(`${e.view}\u0000${e.by}`, e.by);
            },
            found: () => ({
                failures: [...found].map(([key, by]) => `occluded: ${by} paints an opaque background over view "${key.split("\u0000")[0]}"`),
                tested: [...tested],
            }),
        };
    },
};
