import type { Box, Cutout } from "../types.js";

const intersect = (a: Box, b: Box): Box => {
  const x0 = Math.max(a.x, b.x);
  const y0 = Math.max(a.y, b.y);
  const x1 = Math.min(a.x + a.w, b.x + b.w);
  const y1 = Math.min(a.y + a.h, b.y + b.h);
  return { x: x0, y: y0, w: Math.max(0, x1 - x0), h: Math.max(0, y1 - y0) };
};

const toBox = (r: DOMRect): Box => ({ x: r.x, y: r.y, w: r.width, h: r.height });

/** Whether an element clips its children: any overflow value other than `visible`. */
function clips(cs: CSSStyleDeclaration): boolean {
  return [cs.overflow, cs.overflowX, cs.overflowY].some((v) => v !== "" && v !== "visible");
}

function radiusPx(cs: CSSStyleDeclaration, box: Box): number {
  const raw = cs.borderTopLeftRadius || (cs.borderRadius || "").split(/[\s/]+/)[0] || "";
  const v = parseFloat(raw);
  if (!Number.isFinite(v)) return 0;
  return raw.endsWith("%") ? (v / 100) * Math.min(box.w, box.h) : v;
}

/**
 * Reads what the stage needs from a placeholder: its box, opacity, radius and clip.
 * Returns null when the element is detached. Call it every frame, after page writes.
 */
export function readCutout(el: Element): Cutout | null {
  if (!el.isConnected) return null;
  const view = el.ownerDocument.defaultView;
  if (!view) return null;
  const box = toBox(el.getBoundingClientRect());
  let opacity = 1;
  let hidden = false;
  let clip: Box | null = null;
  let radius = 0;
  let fixed = false;
  for (let node: Element | null = el; node; node = node.parentElement) {
    const cs = view.getComputedStyle(node);
    const o = parseFloat(cs.opacity);
    if (Number.isFinite(o)) opacity *= o;
    if (cs.display === "none" || cs.visibility === "hidden") hidden = true;
    if (cs.position === "fixed") fixed = true;
    if (node === el) {
      radius = radiusPx(cs, box);
    } else if (node !== el.ownerDocument.documentElement && clips(cs)) {
      // The root's own scroll clip is the window, which the stage intersects itself.
      const b = toBox(node.getBoundingClientRect());
      clip = clip ? intersect(clip, b) : b;
    }
  }
  return { box, opacity, radius, clip, hidden, fixed };
}
