import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeBrowser, openPage } from "../../src/checks/harness.ts";
import type { PageHandle } from "../../src/checks/harness.ts";
import { serve } from "../../src/checks/serve.ts";
import { waitFrames } from "../../src/checks/check.ts";

const ROOT = path.resolve(import.meta.dirname, "../..");
let server: Awaited<ReturnType<typeof serve>>;

beforeAll(async () => {
  server = await serve(ROOT);
});
afterAll(async () => {
  await closeBrowser();
  await server.close();
});

const W = 1280;
const H = 720;
type Fx = { px(x: number, y: number): number[] };
type State = { views: { id: string; box: { x: number; y: number; w: number; h: number } | null }[] };

async function open(query: string): Promise<PageHandle> {
  const h = await openPage(`${server.url}/test/pages/fixtures/two-views.html?stage-test&headless${query}`, { viewport: { width: W, height: H } });
  await h.page.waitForFunction("window.__fx !== undefined && window.__stage !== undefined", undefined, { timeout: 15_000 });
  await waitFrames(h, 4);
  return h;
}

/** A grid of points over the window, the four corners included. */
const POINTS: [number, number][] = [0, 1, 2, 3, 4].flatMap((i) => [0, 1, 2, 3, 4].map((j) => [i === 0 ? 1 : i === 4 ? W - 2 : (W * i) / 4, j === 0 ? 1 : j === 4 ? H - 2 : (H * j) / 4] as [number, number]));

const pixels = (h: PageHandle): Promise<number[][]> => h.page.evaluate((pts) => pts.map(([x, y]) => (window as unknown as { __fx: Fx }).__fx.px(x, y)), POINTS);

describe("solo mode", () => {
  it("?scene=a draws scene a over the whole window, with alpha 1 everywhere", async () => {
    const h = await open("&scene=a");
    try {
      const s = await h.stage<State>("state");
      expect(s.views.find((v) => v.id === "a")?.box).toEqual({ x: 0, y: 0, w: W, h: H });
      const px = await pixels(h);
      for (const p of px) expect(p[3]).toBe(255);
      // Scene a is red (#c04020), within the dither's 1/255 and a little more. The fixture lights a corner quad at 4.0 (0 to 10% of the box), so a point there is skipped.
      for (const [i, p] of px.entries()) {
        const [x, y] = POINTS[i] as [number, number];
        if (x < W * 0.1 && y < H * 0.1) continue;
        expect(Math.abs((p[0] ?? 0) - 192)).toBeLessThanOrEqual(3);
        expect(Math.abs((p[1] ?? 0) - 64)).toBeLessThanOrEqual(3);
        expect(Math.abs((p[2] ?? 0) - 32)).toBeLessThanOrEqual(3);
      }
    } finally {
      await h.close();
    }
  });

  it("no page is left around it: the other view's placeholder is hidden, the page cannot scroll", async () => {
    const h = await open("&scene=a");
    try {
      const out = await h.page.evaluate(() => ({
        b: getComputedStyle(document.getElementById("b") as HTMLElement).display,
        scrollable: document.documentElement.scrollHeight > innerHeight,
        scrollY,
      }));
      expect(out).toEqual({ b: "none", scrollable: false, scrollY: 0 });
    } finally {
      await h.close();
    }
  });

  it("control: without ?scene the page is not solo, and the window has transparent pixels outside the views", async () => {
    const h = await open("");
    try {
      const px = await pixels(h);
      expect(px.some((p) => (p[3] ?? 255) < 255)).toBe(true);
    } finally {
      await h.close();
    }
  });

  it("another scene is solo too: ?scene=b draws blue", async () => {
    const h = await open("&scene=b");
    try {
      const px = await pixels(h);
      for (const p of px) expect(p[3]).toBe(255);
      expect(Math.abs((px[12]?.[2] ?? 0) - 192)).toBeLessThanOrEqual(3);
    } finally {
      await h.close();
    }
  });
});
