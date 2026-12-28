import { describe, expect, it } from "vitest";
import type { PageHandle } from "../../src/checks/harness.ts";
import { onCanvas, openReady, serveRepo } from "./rig.ts";

const PAGE = "test/pages/fixtures/edges.html";
const server = serveRepo();

/** The drawing buffer's alpha (0 to 255) at `fx` of the view's width from its left side, on the view's middle row, after a fresh draw. */
async function alphaAt(h: PageHandle, fx: number): Promise<{ a: number; w: number }> {
  await h.stage("seekScene", "tint", 0, 0);
  return onCanvas(h, `{ a: px.readPx(gl, canvas, box.x + ${fx} * box.w, box.y + box.h / 2)[3], w: box.w }`);
}

describe("fade edges given as a share of the box", () => {
  // The left fade is { share: 0.25 }: a linear ramp over a quarter of the box's width, so the alpha at an eighth of the width is about half.
  // After the box grows the ramp grows with it: the share is read from the box each frame, not once when the view is made.
  it("fade over the share of the box's width, and follow the box when it is resized", async () => {
    const h = await openReady(`${server.url}/${PAGE}?stage-test&headless`, { ready: "window.__stage !== undefined", viewport: { width: 960, height: 540 }, frames: 3 });
    try {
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
