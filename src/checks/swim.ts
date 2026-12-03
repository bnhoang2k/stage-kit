import type { Check } from "./check.js";
import { FRAME_WAIT_MS, NoFrameError } from "./check.js";
import type { PageHandle } from "./harness.js";

/** src: spec "Checks", `swim`: "within 1 px". */
const TOLERANCE = 1;

/** src: a step of 1/255 changes no 8-bit pixel, so an opacity closer than that to the placeholder's cannot be told apart on screen. */
const OPACITY_TOLERANCE = 1 / 255;

/** src: a scroll walk of 60 frames per screen: one window height of scroll in this many frames, so a one-frame lag moves a box by a window height over 60. */
const SCROLL_FRAMES_PER_SCREEN = 60;

type Worst = { view: string; what: string; d: number };

/**
 * Passes when every drawn cutout equals its placeholder's box, opacity, radius and clip in the same frame (the box, radius and clip within
 * 1 px, the opacity within 1/255), while the page scrolls and while any CSS or web animation moves a placeholder. The check scrolls the page top
 * to bottom in small steps, one per frame. After each stage frame it reads what the stage drew from `state()` and reads the placeholder fresh,
 * through `Element.prototype` and `computedStyleMap` (a page that patched the element's own method or `getComputedStyle` does not fool it). The
 * stage's frame callback runs first (it registered first), so both are of one frame. With `--log`, each stop (`stops`) gets a fresh page that plays the
 * log to it first. `tested`: the wanted views sampled in the window.
 */
export const check: Check = {
  name: "swim",
  perView: true,
  async run(ctx) {
    // With --log, one fresh page per stop plays the log to it first (`openAt`), so a view an input opens is up while the page scrolls.
    let worst: Worst | null = null;
    const tested = new Set<string>();
    for (const stop of await ctx.stops()) {
      const out = await scrollRead(await ctx.openAt(stop), ctx.views);
      for (const id of out.sampled) tested.add(id);
      if (out.worst && (!worst || out.worst.d > worst.d)) worst = out.worst;
    }
    if (worst) {
      const w: Worst = worst;
      const unitName = w.what === "opacity" ? "" : " px";
      return { failures: [`swim: the drawn ${w.what} of view "${w.view}" is ${Number.isFinite(w.d) ? w.d.toFixed(w.what === "opacity" ? 3 : 1) : "unequal"}${unitName} from its placeholder's in the same frame (most allowed: ${w.what === "opacity" ? OPACITY_TOLERANCE.toFixed(3) : TOLERANCE}${unitName})`], tested: [...tested] };
    }
    return { failures: [], tested: [...tested] };
  },
};

/** Scrolls page `h` top to bottom, one step a frame, and compares each drawn view in the window with its placeholder. Closes the page. */
async function scrollRead(h: PageHandle, only: string[] | null): Promise<{ worst: Worst | null; sampled: string[] }> {
    try {
      const out = await h.page.evaluate(
        ({ frames, limit, only }) =>
          new Promise<{ worst: Worst | null; samples: number; sampled: string[]; timedOut: boolean }>((resolve) => {
            type Box = { x: number; y: number; w: number; h: number };
            type Cut = { opacity: number; radius: number; clip: Box | null };
            type Stage = { state(): { t: number; views: { id: string; box: Box | null; cut: Cut | null }[] }; element(id: string): Element | null };
            const w = window as unknown as {
              __stage: Stage;
              __stageOriginals?: { requestAnimationFrame(cb: FrameRequestCallback): number };
            };
            const raf = w.__stageOriginals?.requestAnimationFrame ?? requestAnimationFrame.bind(window);
            const read = Element.prototype.getBoundingClientRect;
            const unit = (el: Element, prop: string): { value: number; unit: string } | null => {
              const v = el.computedStyleMap().get(prop) as unknown as { value?: number; unit?: string } | undefined;
              return v && typeof v.value === "number" ? { value: v.value, unit: v.unit ?? "" } : null;
            };
            const word = (el: Element, prop: string): string => String(el.computedStyleMap().get(prop) ?? "");
            const step = Math.max(1, Math.ceil(innerHeight / frames));
            const maxY = Math.max(0, document.documentElement.scrollHeight - innerHeight);
            let worst: Worst | null = null;
            let samples = 0;
            const sampled = new Set<string>();
            let last = w.__stage.state().t;
            let y = 0;
            let idle = 0;
            let lastAt = performance.now();
            const note = (view: string, what: string, d: number, tol: number): void => {
              if (d > tol && (!worst || d > worst.d)) worst = { view, what, d };
            };
            const tick = (): void => {
              const s = w.__stage.state();
              if (s.t !== last) {
                last = s.t;
                lastAt = performance.now();
                for (const v of s.views) {
                  if (only && !only.includes(v.id)) continue;
                  const el = w.__stage.element(v.id);
                  if (!v.box || !v.cut || !el) continue;
                  const r = read.call(el);
                  // Only a view that is in the window is drawn.
                  if (r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) continue;
                  samples++;
                  sampled.add(v.id);
                  note(v.id, "box", Math.max(Math.abs(v.box.x - r.x), Math.abs(v.box.y - r.y), Math.abs(v.box.w - r.width), Math.abs(v.box.h - r.height)), 1);
                  // Opacity: the product up the tree. Clip: the boxes of the ancestors that clip.
                  let opacity = 1;
                  let clip: Box | null = null;
                  for (let n: Element | null = el; n; n = n.parentElement) {
                    opacity *= unit(n, "opacity")?.value ?? 1;
                    if (n !== el && n !== document.documentElement && (word(n, "overflow-x") !== "visible" || word(n, "overflow-y") !== "visible")) {
                      const b = read.call(n);
                      const x0: number = clip ? Math.max(clip.x, b.x) : b.x;
                      const y0: number = clip ? Math.max(clip.y, b.y) : b.y;
                      const x1: number = clip ? Math.min(clip.x + clip.w, b.right) : b.right;
                      const y1: number = clip ? Math.min(clip.y + clip.h, b.bottom) : b.bottom;
                      clip = { x: x0, y: y0, w: Math.max(0, x1 - x0), h: Math.max(0, y1 - y0) };
                    }
                  }
                  note(v.id, "opacity", Math.abs(v.cut.opacity - opacity), 1 / 255);
                  const rad = unit(el, "border-top-left-radius");
                  const radius = rad ? (rad.unit === "percent" ? (rad.value / 100) * Math.min(r.width, r.height) : rad.value) : 0;
                  note(v.id, "radius", Math.abs(v.cut.radius - radius), 1);
                  if ((clip === null) !== (v.cut.clip === null)) note(v.id, "clip", Infinity, 1);
                  else if (clip && v.cut.clip) {
                    const c = v.cut.clip as Box;
                    const f = clip as Box;
                    note(v.id, "clip", Math.max(Math.abs(c.x - f.x), Math.abs(c.y - f.y), Math.abs(c.w - f.w), Math.abs(c.h - f.h)), 1);
                  }
                }
                if (y >= maxY) {
                  // At the bottom: let a few frames pass so a static page is read too, then stop.
                  if (++idle >= 3) return resolve({ worst, samples, sampled: [...sampled], timedOut: false });
                } else {
                  y = Math.min(maxY, y + step);
                  scrollTo(0, y);
                }
              }
              if (performance.now() - lastAt > limit) return resolve({ worst, samples, sampled: [...sampled], timedOut: true });
              raf(tick);
            };
            raf(tick);
          }),
        { frames: SCROLL_FRAMES_PER_SCREEN, limit: FRAME_WAIT_MS, only },
      );
      // The time-out is for a stage that stops drawing for the bound, not for a page that is long.
      if (out.timedOut) throw new NoFrameError();
      return { worst: out.worst, sampled: out.sampled };
    } finally {
      await h.close();
    }
}
