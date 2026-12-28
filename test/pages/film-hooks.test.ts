// The stage's two film hooks, on bar 02 (the longest bar): `programs()` and `stepTo(ms)`. A recording takes 1,380 frames; a seek to each
// from 0 would cost over an hour (9 s for 30 s of film), so `stepTo` goes on from the last step. These tests hold it to the one rule that
// makes that safe: a frame reached by stepping is the frame a fresh seek draws, pixel for pixel.
import { beforeAll, describe, expect, it } from "vitest";
import type { PageHandle } from "../../src/checks/harness.ts";
import { openReady, serveRepo } from "./rig.ts";

const server = serveRepo();

/** The bar's picture is 288 x 180 here: large enough that a frame off by one step shows, and a small part of the time a full page takes in software. */
const WINDOW = { width: 320, height: 240 };

/** The pixels on screen now, as PNG bytes. */
const shot = (h: PageHandle): Promise<Buffer> => h.page.screenshot({ type: "png", timeout: 100_000 });

/**
 * How two screenshots differ: the number of pixels that differ in any channel, and the largest channel difference (decoded in the page, so no PNG
 * library). Two plain seeks to one time are not always equal to the last bit: about one in four of them differs from another at the pixel at the
 * centre of the page by 3 levels (software WebGL, a pixel of the bar's own light), with no stepping involved. So "the same frame" is read as at most
 * `SAME.n` pixels and `SAME.max` levels apart. A frame stepped to with a skipped update differs in thousands of pixels.
 */
async function diff(h: PageHandle, a: Buffer, b: Buffer): Promise<{ n: number; max: number }> {
  return h.page.evaluate(
    async ([x, y]) => {
      const px = async (s: string): Promise<Uint8ClampedArray> => {
        const im = new Image();
        im.src = `data:image/png;base64,${s}`;
        await im.decode();
        const c = document.createElement("canvas");
        c.width = im.width;
        c.height = im.height;
        const g = c.getContext("2d") as CanvasRenderingContext2D;
        g.drawImage(im, 0, 0);
        return g.getImageData(0, 0, im.width, im.height).data;
      };
      const p = await px(x as string);
      const q = await px(y as string);
      let n = 0;
      let max = 0;
      for (let i = 0; i < p.length; i += 4) {
        const d = Math.max(Math.abs((p[i] as number) - (q[i] as number)), Math.abs((p[i + 1] as number) - (q[i + 1] as number)), Math.abs((p[i + 2] as number) - (q[i + 2] as number)));
        if (d > 0) n++;
        if (d > max) max = d;
      }
      return { n, max };
    },
    [a.toString("base64"), b.toString("base64")] as const,
  );
}

const SAME = { n: 2, max: 4 };

describe("film hooks", () => {
  // One page for them all: most of a case is the page's load and the first drawing of each place. The first case starts on the page as it loaded.
  let h: PageHandle;
  beforeAll(async () => {
    h = await openReady(`${server.url}/bars/02-letter/index.html?seek&stage-test&headless`, { ready: "window.__stage !== undefined", viewport: WINDOW });
  });

  it("a step that is not a whole 1/60 s one replays from 0, and the frame still equals a fresh seek's", async () => {
    await h.stage("stepTo", 1000);
    await h.stage("stepTo", 1010); // 600 whole steps and a short one: the page no longer stands on the grid
    const offGrid = await shot(h);
    await h.stage("stepTo", 1500);
    const after = await shot(h);
    await h.stage("seek", 1010);
    const d1 = await diff(h, offGrid, await shot(h));
    expect(d1.n, `stepTo(1010) differs from seek(1010) in ${d1.n} pixels`).toBeLessThanOrEqual(SAME.n);
    await h.stage("seek", 1500);
    const d2 = await diff(h, after, await shot(h));
    expect(d2.n, `stepTo(1500) after an off-grid step differs from seek(1500) in ${d2.n} pixels`).toBeLessThanOrEqual(SAME.n);
    expect(Math.max(d1.max, d2.max)).toBeLessThanOrEqual(SAME.max);
  }, 120_000);

  it("stepTo to a time behind the page rejects, and the page stays where it was", async () => {
    await h.stage("seek", 0);
    await h.stage("stepTo", 2000);
    const before = await h.stage<{ t: number }>("state");
    const err = await h.page.evaluate(() => (window as unknown as { __stage: { stepTo(ms: number): Promise<void> } }).__stage.stepTo(1000).then(() => "resolved", (e: Error) => `${e.name}: ${e.message}`));
    expect(err).toMatch(/^RangeError: .*1000/);
    expect((await h.stage<{ t: number }>("state")).t).toBe(before.t);
    await expect(h.stage("stepTo", 2000)).resolves.toBeUndefined(); // the same time is no step back
  }, 120_000);

  it("programs() counts the renderer's programs, and a seek to 30 s compiles more than a seek to 0", async () => {
    await h.stage("seek", 0);
    const first = await h.stage<number>("programs");
    expect(first).toBe((await h.stage<{ programs: number }>("state")).programs);
    await h.stage("seek", 30000);
    const last = await h.stage<number>("programs");
    expect(last).toBeGreaterThan(first);
  }, 120_000);

  it("a frame reached by stepTo equals the frame a fresh seek draws (bar 02 at 2.0 s, 16.5 s, 26.0 s)", async () => {
    const times = [2000, 16500, 26000];
    const stepped: Buffer[] = [];
    await h.stage("seek", 0);
    for (const ms of times) {
      await h.stage("stepTo", ms);
      stepped.push(await shot(h));
    }
    for (const [i, ms] of times.entries()) {
      await h.stage("seek", ms);
      const fresh = await shot(h);
      // Not a blank page: the frames differ from each other, so equality below means something.
      if (i > 0) expect((await diff(h, fresh, stepped[i - 1]!)).n).toBeGreaterThan(1000);
      const d = await diff(h, stepped[i]!, fresh);
      expect(d.n, `stepTo(${ms}) differs from seek(${ms}) in ${d.n} pixels, by up to ${d.max}`).toBeLessThanOrEqual(SAME.n);
      expect(d.max).toBeLessThanOrEqual(SAME.max);
    }
  }, 120_000);
});
