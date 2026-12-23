import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeBrowser, openPage } from "../../src/checks/harness.ts";
import { serve } from "../../src/checks/serve.ts";
import { waitFrames } from "../../src/checks/check.ts";

const ROOT = path.resolve(import.meta.dirname, "../..");
const PAGE = "test/pages/fixtures/snap.html";
let server: Awaited<ReturnType<typeof serve>>;

beforeAll(async () => {
  server = await serve(ROOT);
});
afterAll(async () => {
  await closeBrowser();
  await server.close();
});

describe("a view's target lands texel for pixel", () => {
  // The view's left side is at 40.5 CSS px. Its scene is white on the left half and black on the right, split on a whole texel.
  // Drawn texel for pixel, every canvas pixel on the row is white or black. Resampled half a pixel off, the split turns into a grey column.
  it("a box on a fractional pixel is drawn from its target without resampling", async () => {
    const h = await openPage(`${server.url}/${PAGE}?stage-test&headless`, { viewport: { width: 960, height: 540 } });
    try {
      await h.page.waitForFunction("window.__stage !== undefined", undefined, { timeout: 15_000, polling: 100 });
      await waitFrames(h, 3);
      const row = await h.page.evaluate(() => {
        const b = (window as unknown as { __stage: { state(): { views: { box: { x: number; y: number; w: number; h: number } }[] } } }).__stage.state().views[0]!.box;
        const canvas = document.querySelector("canvas") as HTMLCanvasElement;
        const gl = canvas.getContext("webgl2") as WebGL2RenderingContext;
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        const r = canvas.getBoundingClientRect();
        const sx = canvas.width / r.width;
        const x0 = Math.ceil((b.x - r.left) * sx) + 2;
        const x1 = Math.floor((b.x + b.w - r.left) * sx) - 2;
        const y = canvas.height - 1 - Math.floor((b.y + b.h / 2 - r.top) * (canvas.height / r.height));
        const out = new Uint8Array(4 * (x1 - x0));
        gl.readPixels(x0, y, x1 - x0, 1, gl.RGBA, gl.UNSIGNED_BYTE, out);
        const red = Array.from(out.filter((_, i) => i % 4 === 0));
        return { bx: b.x, white: red.filter((v) => v >= 250).length, black: red.filter((v) => v <= 5).length, grey: red.filter((v) => v > 5 && v < 250) };
      });
      expect(row.bx).toBe(40.5);
      expect(row.white).toBeGreaterThan(150);
      expect(row.black).toBeGreaterThan(150);
      expect(row.grey, "no resampled (grey) pixel at the split").toEqual([]);
    } finally {
      await h.close();
    }
  }, 60_000);
  // At a fractional device ratio the canvas, the frame target and the finishing pass each rounded the window's size their own way, so the whole
  // picture was stretched by up to a pixel: grey at the split, more of it toward the right. 960 x 540 at 1.5 divides evenly and is the control.
  for (const [width, height, ratio] of [[960, 540, 1.5], [961, 541, 1.5], [1537, 731, 1.25], [1745, 900, 1.1]] as const) {
    it(`no pixel is resampled at ${width} x ${height}, ratio ${ratio}`, async () => {
      const h = await openPage(`${server.url}/${PAGE}?stage-test&headless`, { viewport: { width, height }, deviceScaleFactor: ratio });
      try {
        await h.page.waitForFunction("window.__stage !== undefined", undefined, { timeout: 15_000, polling: 100 });
        await h.page.evaluate((left) => {
          const el = document.getElementById("view") as HTMLElement;
          Object.assign(el.style, { width: "200px", height: "100px", marginLeft: `${left}px` });
        }, width - 220);
        await waitFrames(h, 3);
        const reds = await boxReds(h);
        expect(reds.filter((v) => v >= 250).length).toBeGreaterThan(1000);
        expect(reds.filter((v) => v <= 5).length).toBeGreaterThan(1000);
        // The scene's own split may fall inside one texel when the target is an odd number of px wide: that is one column, not a resample.
        const rows = Math.floor(100 * ratio);
        expect(reds.filter((v) => v > 5 && v < 250).length).toBeLessThanOrEqual(rows);
      } finally {
        await h.close();
      }
    }, 60_000);
  }
  // A box at x 40.6, 400.3 px wide covers whole pixels 41 to 441 once snapped: 400. `ceil(400.3)` would make the target 401 wide, one texel
  // more than the pixels it lands on, so the picture would be drawn a column narrower than it was made.
  it("a view's target is the box's snapped pixel extent, not its rounded-up size", async () => {
    const h = await openPage(`${server.url}/${PAGE}?stage-test&headless`, { viewport: { width: 960, height: 540 } });
    try {
      await h.page.waitForFunction("window.__stage !== undefined", undefined, { timeout: 15_000, polling: 100 });
      await h.page.evaluate(() => {
        const el = document.getElementById("view") as HTMLElement;
        el.style.marginLeft = "40.6px";
        el.style.width = "400.3px";
        el.style.marginTop = "40.4px";
        el.style.height = "200.2px";
      });
      await waitFrames(h, 3);
      const got = await h.page.evaluate(() => {
        const st = (window as unknown as { __stage: { state(): { views: { box: { x: number; y: number; w: number; h: number } }[] }; target(id: string): { w: number; h: number } | null } }).__stage;
        const t = st.target("split")!;
        return { box: st.state().views[0]!.box, w: t.w, h: t.h };
      });
      expect(got.box.w).toBeCloseTo(400.3, 1); // layout keeps 1/64 px: 400.296875
      // round(40.6 + 400.3) - round(40.6) = 441 - 41; the canvas sits a whole number of px above the window, so y snaps the same way
      expect({ w: got.w, h: got.h }).toEqual({ w: Math.round(got.box.x + got.box.w) - Math.round(got.box.x), h: Math.round(got.box.y + got.box.h) - Math.round(got.box.y) });
      expect(got.w).toBe(400);
    } finally {
      await h.close();
    }
  }, 60_000);
  // The canvas starts about `margin` (240 px by default) above the window. At a ratio of 1.435, 240 x 1.435 = 344.4 is not a whole pixel: a canvas
  // that started there would snap a box's edges at another fraction than the window does, and the picture could land one pixel off. It starts on a
  // whole pixel instead (`Grid.lead`), so the snap in the window, the snap on the canvas and the target's size are one number.
  it("at a fractional margin x ratio, the target's extent equals the extent it lands on", async () => {
    const PR = 1.435;
    // a grid of tops and heights
    const cases: { top: number; height: number }[] = [];
    for (let top = 30; top < 31; top += 0.1) for (let height = 200; height < 201; height += 0.1) cases.push({ top, height });
    const h = await openPage(`${server.url}/${PAGE}?stage-test&headless`, { viewport: { width: 960, height: 540 }, deviceScaleFactor: PR });
    try {
      await h.page.waitForFunction("window.__stage !== undefined", undefined, { timeout: 15_000, polling: 100 });
      const mismatches: string[] = [];
      const lead = await h.page.evaluate(() => -document.querySelector("canvas")!.getBoundingClientRect().top);
      expect(Math.abs(lead * PR - Math.round(lead * PR)), `the canvas starts a whole number of pixels above the window (${lead} px)`).toBeLessThan(0.01);
      expect(Math.abs(lead - 240)).toBeLessThan(1 / PR);
      for (const c of cases) {
        await h.page.evaluate((cc) => {
          const el = document.getElementById("view") as HTMLElement;
          el.style.marginTop = `${cc.top}px`;
          el.style.height = `${cc.height}px`;
        }, c);
        await waitFrames(h, 2);
        const got = await h.page.evaluate(() => {
          const st = (window as unknown as { __stage: { state(): { views: { box: { x: number; y: number; w: number; h: number } }[]; ratio?: number }; target(id: string): { w: number; h: number } | null } }).__stage;
          const t = st.target("split")!;
          return { box: st.state().views[0]!.box, h: t.h };
        });
        const pr = PR;
        const landed = Math.round((got.box.y + lead + got.box.h) * pr) - Math.round((got.box.y + lead) * pr);
        const inWindow = Math.round((got.box.y + got.box.h) * pr) - Math.round(got.box.y * pr);
        if (got.h !== landed || got.h !== inWindow) mismatches.push(`y ${got.box.y} h ${got.box.h}: target ${got.h}, landed ${landed}, in the window ${inWindow}`);
      }
      expect(mismatches, "target rows equal the rows it lands on").toEqual([]);
    } finally {
      await h.close();
    }
  }, 120_000);
});

/** Every red value inside the view's box on the canvas (a margin of 2 px kept clear of the box's sides). */
async function boxReds(h: Awaited<ReturnType<typeof openPage>>): Promise<number[]> {
  return h.page.evaluate(() => {
    const b = (window as unknown as { __stage: { state(): { views: { box: { x: number; y: number; w: number; h: number } }[] } } }).__stage.state().views[0]!.box;
    const canvas = document.querySelector("canvas") as HTMLCanvasElement;
    const gl = canvas.getContext("webgl2") as WebGL2RenderingContext;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const r = canvas.getBoundingClientRect();
    const s = canvas.width / r.width;
    const x0 = Math.ceil((b.x - r.left) * s) + 2;
    const x1 = Math.floor((b.x + b.w - r.left) * s) - 2;
    const yTop = Math.ceil((b.y - r.top) * s) + 2;
    const yBot = Math.floor((b.y + b.h - r.top) * s) - 2;
    const out = new Uint8Array(4 * (x1 - x0) * (yBot - yTop));
    gl.readPixels(x0, canvas.height - yBot, x1 - x0, yBot - yTop, gl.RGBA, gl.UNSIGNED_BYTE, out);
    return Array.from(out.filter((_, i) => i % 4 === 0));
  });
}

describe("a view may ask for no multisampling (samples: 0)", () => {
  // The same diagonal edge twice: on the stage's default (multisampled where float targets allow) its edge pixels blend white and black; with
  // `samples: 0` every pixel is one of the two source colours. The first case shows the read can see a blend.
  it("a samples-0 view's edge pixels hold only the two source colours; the default view's blend", async () => {
    const counts: Record<string, { grey: number; white: number; black: number; samples: number }> = {};
    for (const pick of ["diagonal", "diagonal-msaa"]) {
      const h = await openPage(`${server.url}/${PAGE}?stage-test&headless&scene=${pick}`, { viewport: { width: 960, height: 540 } });
      try {
        await h.page.waitForFunction("window.__stage !== undefined", undefined, { timeout: 15_000, polling: 100 });
        await waitFrames(h, 3);
        const reds = await boxReds(h);
        const samples = await h.page.evaluate(() => (window as unknown as { __stage: { state(): { caps: { samples: number } } } }).__stage.state().caps.samples);
        counts[pick] = { grey: reds.filter((v) => v > 5 && v < 250).length, white: reds.filter((v) => v >= 250).length, black: reds.filter((v) => v <= 5).length, samples };
      } finally {
        await h.close();
      }
    }
    expect(counts["diagonal-msaa"]!.samples, "this browser multisamples float targets (else the test cannot tell)").toBeGreaterThan(0);
    expect(counts["diagonal-msaa"]!.grey, "the default view blends its edge").toBeGreaterThan(50);
    expect(counts["diagonal"]!.white).toBeGreaterThan(1000);
    expect(counts["diagonal"]!.black).toBeGreaterThan(1000);
    expect(counts["diagonal"]!.grey, "no pixel of the samples-0 view blends two sources").toBe(0);
  }, 60_000);
  // A target that is not its box times the frame's ratio (one the stage clamped, or one drawn at a lower
  // ratio) is stretched over its whole box. A `texelBox` that took every target texel for pixel would draw this box x 2 target at 2/3 of the
  // box at ratio 3, and its right and bottom inner corners would read empty.
  it("a target at a lower ratio than the frame's fills its whole box: the inner corners read it, just outside reads nothing", async () => {
    const h = await openPage(`${server.url}/test/pages/fixtures/stretch.html`, { viewport: { width: 400, height: 300 } });
    try {
      await h.page.waitForFunction("window.__stretch !== undefined", undefined, { timeout: 15_000, polling: 100 });
      const got = await h.page.evaluate(() => {
        const f = (window as unknown as { __stretch: { box: { x: number; y: number; w: number; h: number }; pr: number; low: { w: number; h: number }; px(x: number, y: number): number[] } }).__stretch;
        const b = f.box;
        const at = (x: number, y: number): number[] => f.px(x, y);
        return {
          low: f.low,
          pr: f.pr,
          box: b,
          inside: [at(b.x + 1, b.y + 1), at(b.x + b.w - 1, b.y + 1), at(b.x + 1, b.y + b.h - 1), at(b.x + b.w - 1, b.y + b.h - 1), at(b.x + b.w / 2, b.y + b.h / 2)],
          outside: [at(b.x - 1, b.y + b.h / 2), at(b.x + b.w + 1, b.y + b.h / 2), at(b.x + b.w / 2, b.y - 1), at(b.x + b.w / 2, b.y + b.h + 1)],
        };
      });
      expect(got.low.w, "the target is the box at ratio 2, under the frame's 3").toBe(Math.round(got.box.w * 2));
      for (const p of got.inside) expect(p).toEqual([255, 0, 0, 255]);
      for (const p of got.outside) expect(p[3]).toBe(0);
    } finally {
      await h.close();
    }
  }, 60_000);

});
