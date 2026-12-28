// Bar 02's page as it ships (needs `pnpm build`): what it downloads and what a lost graphics context does to it. The page is seeked, not played, so a
// moment of the take is the same step each time.
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeBrowser, openPage } from "../../src/checks/harness.ts";
import type { PageHandle } from "../../src/checks/harness.ts";
import { serve } from "../../src/checks/serve.ts";

const ROOT = path.resolve(import.meta.dirname, "../..");
const BAR = "/bars/02-letter/";
/** Seconds of the take: one in each place it goes through, and one at each opening between two of them. */
const MOMENTS = [2, 5, 12, 20, 24, 27, 33, 38, 45];
/** The room with the night town in its window, the dawn town, the coast: each reads a sky's light of its own. */
const LIT = [2, 12, 27];

/**
 * Before the page's own scripts: notes every picture file the page asks for (`asked`, each time it does) and every one sent to the graphics card
 * (`sent`), and makes room in the browser's list of downloads.
 */
const NOTE = `(() => {
  const own = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "src");
  const at = (url) => new URL(url, location.href).pathname;
  const note = (window.__files = { asked: [], sent: new Set() });
  Object.defineProperty(HTMLImageElement.prototype, "src", { ...own, set(v) { note.asked.push(at(v)); own.set.call(this, v); } });
  for (const name of ["texImage2D", "texSubImage2D"]) {
    const call = WebGL2RenderingContext.prototype[name];
    WebGL2RenderingContext.prototype[name] = function (...a) {
      const image = a.at(-1);
      if (image instanceof HTMLImageElement) note.sent.add(at(image.src));
      return call.apply(this, a);
    };
  }
  performance.setResourceTimingBufferSize(2000);
})()`;

let server: Awaited<ReturnType<typeof serve>>;
let h: PageHandle;

beforeAll(async () => {
  server = await serve(ROOT);
  h = await openPage(`${server.url}${BAR}index.html?seek&stage-test&headless`, { viewport: { width: 240, height: 240 }, initScripts: [NOTE] });
  await h.page.waitForFunction("window.__stage !== undefined && window.__stage.state().handoffs.length > 0 && window.__stage.state().pending.count === 0", undefined, { timeout: 90_000, polling: 100 });
}, 120_000);
afterAll(async () => {
  await h?.close();
  await closeBrowser();
  await server.close();
});

/** Plays from 0 to each moment in turn (they go up) and gives the canvas there, as one string a moment. */
const pictures = (moments: number[]): Promise<string[]> =>
  h.page.evaluate(async (at) => {
    const st = (window as unknown as { __stage: { seek(ms: number): Promise<void>; stepTo(ms: number): Promise<void> } }).__stage;
    const canvas = document.querySelector<HTMLCanvasElement>("[data-stage-kit] canvas")!;
    const gl = canvas.getContext("webgl2")!;
    const out: string[] = [];
    await st.seek(0);
    for (const t of at) {
      await st.stepTo(t * 1000);
      const px = new Uint8Array(canvas.width * canvas.height * 4);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, px);
      const sum = new Uint8Array(await crypto.subtle.digest("SHA-256", px));
      out.push(px.every((v) => v === 0) ? "empty" : Array.from(sum, (b) => b.toString(16).padStart(2, "0")).join(""));
    }
    return out;
  }, moments);

describe("bar 02's page", () => {
  it("draws with every picture it downloads, asks for each file once, and leaves the unlit lantern's light alone", async () => {
    await pictures(MOMENTS);
    const got = await h.page.evaluate<{ asked: string[]; sent: string[]; all: string[] }>(
      "({ asked: window.__files.asked, sent: [...window.__files.sent], all: performance.getEntriesByType('resource').map((e) => new URL(e.name).pathname) })",
    );
    // A picture inside a model (a blob) is not a file of its own.
    const files = got.asked.filter((f) => f.startsWith(BAR));
    expect(files.length).toBeGreaterThan(20);
    expect(files.filter((f) => !got.sent.includes(f)), "downloaded, and in no picture of the take").toEqual([]);
    expect(files.filter((f, k) => files.indexOf(f) !== k), "asked for twice").toEqual([]);
    const bake = `${BAR}models/lane/bake/`;
    expect(got.all.filter((f) => f.startsWith(`${BAR}models/lane/`)).sort()).toEqual([`${bake}bake.json`, `${bake}lane.glb`, `${bake}sky.png`]);
  }, 240_000);

  it("draws every place as before after a lost graphics context: its skies' light is drawn again", async () => {
    const before = await pictures(LIT);
    expect(before).not.toContain("empty");
    expect(new Set(before).size, "three different pictures").toBe(3);
    await h.page.evaluate(
      () =>
        new Promise<void>((resolve, reject) => {
          const canvas = document.querySelector<HTMLCanvasElement>("[data-stage-kit] canvas")!;
          const ext = canvas.getContext("webgl2")?.getExtension("WEBGL_lose_context");
          if (!ext) return reject(new Error("WEBGL_lose_context is missing"));
          // The browser allows restoreContext only after the lost event has finished dispatching.
          canvas.addEventListener("webglcontextlost", () => setTimeout(() => ext.restoreContext(), 0), { once: true }); // motion-kit:not-motion
          canvas.addEventListener("webglcontextrestored", () => setTimeout(resolve, 0), { once: true }); // motion-kit:not-motion
          ext.loseContext();
        }),
    );
    expect(await pictures(LIT)).toEqual(before);
  }, 240_000);
});
