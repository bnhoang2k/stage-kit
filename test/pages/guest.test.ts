import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeBrowser, openPage } from "../../src/checks/harness.ts";
import type { PageHandle } from "../../src/checks/harness.ts";
import { serve } from "../../src/checks/serve.ts";
import type { ViewCamera } from "../../src/stage/camera.ts";
import type { Seen } from "./fixtures/guest-stub.ts";

const ROOT = path.resolve(import.meta.dirname, "../..");
let server: Awaited<ReturnType<typeof serve>>;

beforeAll(async () => {
  server = await serve(ROOT);
});
afterAll(async () => {
  await closeBrowser();
  await server.close();
});

type Hygiene = { view: string; phase: string; keys: string[] };
type State = { t: number; caps: { float: boolean }; hygiene: Hygiene[] };
type G = {
  seen: Seen;
  cam: { last: (Omit<ViewCamera, "view" | "projection" | "inverseViewProjection"> & { inverseViewProjection: Record<string, number> }) | null };
  px(x: number, y: number): number[];
  model: number[];
};

const PAGE = "/test/pages/fixtures/guest.html";
// View "a" is at page (100, 100, 300, 200). The guest's rectangle is at (50, 50, 100, 100) inside it, so its centre is page (200, 200).
// The ground is linear 0.2; the rectangle is linear (0.8, 0.4, 0.2) at coverage 0.5.
const IN_RECT = { x: 200, y: 200 };
const ON_GROUND = { x: 350, y: 250 };
// View "b" (500, 100, 300, 200) holds 0.4 at coverage 0.5, premultiplied.
const IN_B = { x: 600, y: 200 };

async function open(query = ""): Promise<PageHandle> {
  const h = await openPage(`${server.url}${PAGE}?stage-test&headless${query}`, { viewport: { width: 1280, height: 720 } });
  await h.page.waitForFunction("window.__g !== undefined && window.__stage !== undefined", undefined, { timeout: 15_000 });
  await frames(h, 5);
  return h;
}

/** Waits for n new stage frames (the page clock `t` moving), not for wall time. */
function frames(h: PageHandle, n: number): Promise<void> {
  return h.page.evaluate(
    (count) =>
      new Promise<void>((resolve) => {
        const st = (window as unknown as { __stage: { state(): { t: number } } }).__stage;
        let last = st.state().t;
        let seen = 0;
        const tick = (): void => {
          const t = st.state().t;
          if (t !== last) {
            last = t;
            seen++;
          }
          if (seen >= count) resolve();
          else requestAnimationFrame(tick); // motion-kit:not-motion
        };
        requestAnimationFrame(tick); // motion-kit:not-motion
      }),
    n,
  );
}

const px = (h: PageHandle, p: { x: number; y: number }): Promise<number[]> =>
  h.page.evaluate(([x, y]) => (window as unknown as { __g: G }).__g.px(x as number, y as number), [p.x, p.y] as const);
const seen = (h: PageHandle): Promise<Seen> => h.page.evaluate(() => (window as unknown as { __g: G }).__g.seen);
const state = (h: PageHandle): Promise<State> => h.stage<State>("state");

/**
 * The most the half-coverage rectangle's pixel may differ from 0.5 x colour + 0.5 x ground, in output bytes. The check view writes
 * the stage's linear pixels raw (bypass), so a byte is 255 x the linear value.
 * - Float path: the layer and the view target are half-float (error under 1/2048 of a value, 0.12 byte) and the canvas rounds once
 *   (0.5 byte). Tolerance 1.
 * - 8-bit path: each store or decode moves a display value by up to half a byte step (0.5/255). In linear units that is half a step times
 *   the sRGB curve's slope: 0.9 at linear 0.2, 1.5 at 0.5, 2.0 at 0.8. Worst cases, in linear value: the layer's premultiplied byte,
 *   un-premultiplied at coverage 0.5, is off by a full display step (1/255) at colour 0.8: 1/255 x slope 2.0 x coverage 0.5 = 0.0039; coverage 128/255 against 0.5 moves the mix by 0.0020 x (0.8 - 0.2) = 0.0012; the
 *   ground's own store 0.0018 x 0.5 = 0.0009; the blend's store 0.0030; the frame target's store 0.0030. The sum is 0.0120, 3.1
 *   bytes, plus the canvas rounding (0.5): 4. Measured: 0.5 byte off on both paths. A guest drawn into the SRGB8 view target
 *   (display values encoded a second time) is off by 12.5 bytes, so the bound still tells the two apart.
 */
const TOL = { float: 1, eight: 4 };

const colour = [0.8, 0.4, 0.2];
const ground = 0.2;

for (const path of ["float", "no-float"] as const) {
  const q = path === "float" ? "" : "&nofloat";
  const tol = path === "float" ? TOL.float : TOL.eight;
  describe(`guest on the ${path} path`, () => {
    it("the stage takes the path the page asked for", async () => {
      const h = await open(q);
      try {
        expect((await state(h)).caps.float).toBe(path === "float");
        expect((await seen(h)).host?.output).toBe(path === "float" ? "linear" : "display");
      } finally {
        await h.close();
      }
    });

    it("a half-coverage rectangle shows 0.5 x colour over the scene beneath", async () => {
      const h = await open(q);
      try {
        const inside = await px(h, IN_RECT);
        const outside = await px(h, ON_GROUND);
        for (let i = 0; i < 3; i++) {
          const want = (0.5 * (colour[i] as number) + 0.5 * ground) * 255;
          expect(Math.abs((inside[i] as number) - want), `channel ${i}: got ${inside[i]}, want ${want}`).toBeLessThanOrEqual(tol);
          // Outside the rectangle the scene is untouched: the 0.2 ground.
          expect(Math.abs((outside[i] as number) - ground * 255)).toBeLessThanOrEqual(tol);
        }
        expect(inside[3]).toBe(255);
      } finally {
        await h.close();
      }
    });

    it("three.js draw after a guest is unchanged", async () => {
      const withGuest = await open(`${q}&leak`);
      const reference = await open(`${q}&noguest`);
      try {
        const got = await px(withGuest, IN_B);
        const ref = await px(reference, IN_B);
        // The same draw with and without a guest in the view before it.
        expect(got).toEqual(ref);
        // And the draw is the right one: 0.4 at coverage 0.5, premultiplied (byte 102, alpha 128).
        expect(Math.abs((ref[0] as number) - 0.4 * 255)).toBeLessThanOrEqual(path === "float" ? 1 : 2);
        expect(Math.abs((ref[3] as number) - 128)).toBeLessThanOrEqual(1);
        // The guest left the renderer clean: nothing recorded against the view.
        expect((await state(withGuest)).hygiene).toEqual([]);
      } finally {
        await withGuest.close();
        await reference.close();
      }
    });
  });
}

describe("host", () => {
  it("gives the guest its view's layer, box, camera, model and quality, and the stage's t", async () => {
    const h = await open();
    try {
      const s = await seen(h);
      const host = s.host;
      expect(s.draws).toBeGreaterThan(0);
      // The fixture runs at a device ratio of 1 and render scale 1.
      expect(host?.rect).toEqual({ x: 0, y: 0, w: 300, h: 200 });
      expect(host?.size).toEqual({ w: 300, h: 200 });
      expect(host?.dpr).toBe(1);
      expect(host?.surfaceRect).toEqual({ x: 100, y: 100, w: 300, h: 200 });
      expect(host?.quality).toBe(1);
      expect(host?.pointerId).toBe("a");
      // Scene "a" put its camera at (0.25, 0, 1).
      expect(host?.eye).toEqual([0.25, 0, 1]);
      expect(host?.model).toEqual(await h.page.evaluate(() => (window as unknown as { __g: G }).__g.model));
      expect(host?.ivp).toHaveLength(16);
      // The guest draws with the stage's own clock, never its own: t never goes back in a plain run.
      for (let i = 1; i < s.t.length; i++) expect(s.t[i] as number).toBeGreaterThanOrEqual(s.t[i - 1] as number);
    } finally {
      await h.close();
    }
  });

  it("gives the scene s.camera with the eye, the boxes in both units, the ratio and q", async () => {
    const h = await open();
    try {
      const c = await h.page.evaluate(() => {
        const g = (window as unknown as { __g: G }).__g;
        const cam = g.cam.last;
        return cam && { eye: cam.eye, boxCss: cam.boxCss, boxPx: cam.boxPx, dpr: cam.dpr, q: cam.q };
      });
      expect(c).toEqual({ eye: [0.25, 0, 1], boxCss: { x: 100, y: 100, w: 300, h: 200 }, boxPx: { x: 100, y: 100, w: 300, h: 200 }, dpr: 1, q: 1 });
    } finally {
      await h.close();
    }
  });

  it("a guest reads every field live: after a resize the rect follows the box", async () => {
    const h = await open();
    try {
      await h.page.evaluate(() => {
        const a = document.getElementById("a") as HTMLElement;
        a.style.width = "400px";
        a.style.height = "250px";
      });
      await frames(h, 4);
      const host = (await seen(h)).host;
      expect(host?.rect).toEqual({ x: 0, y: 0, w: 400, h: 250 });
      expect(host?.surfaceRect).toEqual({ x: 100, y: 100, w: 400, h: 250 });
    } finally {
      await h.close();
    }
  });
});
