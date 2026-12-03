import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeBrowser, openPage } from "../../src/checks/harness.ts";
import type { PageHandle } from "../../src/checks/harness.ts";
import { serve } from "../../src/checks/serve.ts";
import { waitFrames } from "../../src/checks/check.ts";

const ROOT = path.resolve(import.meta.dirname, "../..");
const PAGE = "test/pages/fixtures/edges.html";
let server: Awaited<ReturnType<typeof serve>>;

beforeAll(async () => {
  server = await serve(ROOT);
});
afterAll(async () => {
  await closeBrowser();
  await server.close();
});

/** The drawing buffer's alpha (0 to 255) at `fx` of the view's width from its left side, on the view's middle row, after a fresh draw. */
async function alphaAt(h: PageHandle, fx: number): Promise<{ a: number; w: number }> {
  await h.stage("seekScene", "tint", 0, 0);
  return h.page.evaluate((f) => {
    const s = (window as unknown as { __stage: { state(): { views: { box: { x: number; y: number; w: number; h: number } }[] } } }).__stage.state();
    const b = s.views[0]!.box;
    const canvas = document.querySelector("canvas") as HTMLCanvasElement;
    const gl = canvas.getContext("webgl2") as WebGL2RenderingContext;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const out = new Uint8Array(4);
    // The canvas starts a margin above the window: map the point through the canvas's own box, as fixtures/pixels.ts does.
    const r = canvas.getBoundingClientRect();
    const bx = Math.floor((b.x + f * b.w - r.left) * (canvas.width / r.width));
    const by = canvas.height - 1 - Math.floor((b.y + b.h / 2 - r.top) * (canvas.height / r.height));
    gl.readPixels(bx, by, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, out);
    return { a: out[3] ?? -1, w: b.w };
  }, fx);
}

describe("fade edges given as a share of the box", () => {
  // The left fade is { share: 0.25 }: a linear ramp over a quarter of the box's width, so the alpha at an eighth of the width is about half.
  // After the box grows the ramp grows with it: the share is read from the box each frame, not once when the view is made.
  it("fade over the share of the box's width, and follow the box when it is resized", async () => {
    const h = await openPage(`${server.url}/${PAGE}?stage-test&headless`, { viewport: { width: 960, height: 540 } });
    try {
      await h.page.waitForFunction("window.__stage !== undefined", undefined, { timeout: 15_000, polling: 100 });
      await waitFrames(h, 3);
      const before = await alphaAt(h, 0.125);
      expect(before.w).toBe(400);
      expect(Math.abs(before.a - 128)).toBeLessThanOrEqual(6);
      expect((await alphaAt(h, 0.5)).a).toBe(255);

      await h.page.evaluate(() => {
        (document.getElementById("view") as HTMLElement).style.width = "800px";
      });
      // a seek halts the live loop, so no waitFrames here: the next seekScene reads the new box and draws
      const after = await alphaAt(h, 0.125);
      expect(after.w).toBe(800);
      // 100 px in: half of the 200 px ramp (a share), where a fade fixed at the old 100 px would already be whole
      expect(Math.abs(after.a - 128)).toBeLessThanOrEqual(6);
      expect((await alphaAt(h, 0.3)).a).toBe(255);
    } finally {
      await h.close();
    }
  }, 60_000);
});
