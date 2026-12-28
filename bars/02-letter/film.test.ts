// Page guard (needs `pnpm build`): the sidecar's warm list covers the take. Playing only the warm moments builds every program that playing every frame of
// the take builds, so nothing compiles in play after the video hands over to live. It opens the page as `stage-kit film --warm` does: under `?seek` the
// stage warms nothing, so every program shows as it is first built. A list that misses a place (the town at dawn, the brook or the second room) leaves
// programs to compile mid-take and fails here, with the moment that builds each one.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { openPage } from "../../src/checks/harness.ts";
import type { PageHandle } from "../../src/checks/harness.ts";
import { frameMs } from "../../src/cli/film-record.ts";
import { CARD, NO_CARD, ROOT, openReady, serveRepo } from "../../test/pages/rig.ts";

const server = serveRepo();
const FPS = 30;
const FRAMES = 46 * FPS;
/** The recorder's window: the film's own size. */
const WINDOW = { viewport: { width: 1096, height: 900 }, deviceScaleFactor: 1920 / 1064 };

/**
 * Keeps each program the page links, as its two shaders' source: two programs are one when their text is the same. And takes the drawing out: a program is
 * made when its object comes up to be drawn, just before the draw call, so the calls themselves change nothing here. With no graphics card they are nearly
 * all of the time: 1,380 pictures of the film's size.
 */
const PROGRAMS = `(() => {
  const P = WebGL2RenderingContext.prototype;
  for (const call of ["drawArrays", "drawElements", "drawArraysInstanced", "drawElementsInstanced", "drawRangeElements", "clear", "blitFramebuffer", "generateMipmap"]) P[call] = () => undefined;
  const link = P.linkProgram;
  const seen = (window.__programs = []);
  P.linkProgram = function (p) {
    const text = this.getAttachedShaders(p).map((s) => this.getShaderSource(s)).sort().join("\\0");
    if (!seen.includes(text)) seen.push(text);
    return link.call(this, p);
  };
})();`;

type W = { __programs: string[]; __stage: { stepTo(ms: number): Promise<void> } };
/** Steps the page to each of `times` (ms). Gives the times at which it linked a program it had not linked before. */
const stepOver = (h: PageHandle, times: number[]): Promise<number[]> =>
  h.page.evaluate(async (list) => {
    const w = window as unknown as W;
    const built: number[] = [];
    for (const ms of list) {
      const had = w.__programs.length;
      await w.__stage.stepTo(ms);
      if (w.__programs.length > had) built.push(ms);
    }
    return built;
  }, times);

describe("bar 02's warm list covers the take", () => {
  for (const look of ["take", "kit-sun"]) {
    it(`${look}: the programs after its warm moments are the programs after the whole take`, async () => {
      const { warm } = JSON.parse(readFileSync(path.join(ROOT, "bars/02-letter/film", `${look}.json`), "utf8")) as { warm: number[] };
      const q = ["seek", "stage-test", "headless", ...(look === "take" ? [] : [`look=${look}`])].join("&");
      const ready = "window.__stage !== undefined && window.__stage.state().views.length > 0 && window.__stage.state().pending.count === 0";
      const h = await openReady(`${server.url}/bars/02-letter/index.html?${q}`, { ready, within: 60_000, ...WINDOW, hardwareGl: CARD !== null, initScripts: [PROGRAMS] });
      try {
        const programs = (): Promise<number> => h.stage<number>("programs");
        const cold = await programs();
        const moments = [...new Set(warm.map((w) => Math.round(w * FPS)))].sort((a, b) => a - b);
        await h.stage("seek", 0);
        await stepOver(h, moments.filter((k) => k > 0).map((k) => frameMs(k)));
        const afterWarm = await programs();
        // The whole take, from its start: a moment the list dropped must show here as programs built that the warm moments did not build. (The renderer
        // keeps its programs across the seek. Playing on from the last warm moment would only test the take's end.)
        await h.stage("seek", 0);
        const late = await stepOver(h, Array.from({ length: FRAMES - 1 }, (_, i) => frameMs(i + 1)));
        const afterTake = await programs();
        process.stderr.write(`film guard ${look}: ${cold} cold, ${afterWarm} after ${moments.length} warm moments, ${afterTake} after the whole take\n`);
        expect(late.map((ms) => `${(ms / 1000).toFixed(3)} s`), "the moments that built a program the warm moments had not").toEqual([]);
        expect(afterWarm).toBeGreaterThan(cold);
        expect(afterWarm).toBe(afterTake);
      } finally {
        await h.close();
      }
    });
  }
});

// The film's own paths on the real page (needs `pnpm build`, a graphics card and the recorded videos, ~15-40 s a case). `?film-probe` makes the page put
// the film's state and the take's warm moments the stage drew (each with the film's state then) on `window.__letterFilm`.
type Probe = { state: string; drawn: { id: string; film: string }[] };
const MOMENTS = ["night town", "dawn town", "coast", "held brook", "second room"];
/** The videos are too large for git, so a fresh checkout has none. */
const NO_VIDEO = "bar 02's videos are not in this checkout: `pnpm film` records them";
const hasVideo = (look: string): boolean => existsSync(path.join(ROOT, "bars/02-letter/film", `${look}.av1.mp4`));

describe("bar 02's film: no whole-place warm draw while the film is on, and an off film ends warmed", () => {
  for (const look of ["take", "kit-sun"]) {
    /** A case that plays the look's video beside live. */
    const onFilm = (name: string, body: () => Promise<void>): void =>
      void it(
        `${look}: ${name}`,
        async ({ skip }) => {
          skip(!hasVideo(look), NO_VIDEO);
          skip(CARD === null, NO_CARD);
          await body();
        },
        120_000,
      );
    /** Opens the page with the film on and `route` set up first; resolves with the page and a reader of the probe. */
    async function open(route?: (page: import("playwright").Page) => Promise<unknown>) {
      const q = ["film-probe", ...(look === "take" ? [] : [`look=${look}`])].join("&");
      const h = await openPage("about:blank", { viewport: { width: 1096, height: 900 }, hardwareGl: true });
      if (route) await route(h.page);
      await h.page.goto(`${server.url}/bars/02-letter/index.html?${q}`);
      await h.page.waitForFunction("window.__letterFilm !== undefined", undefined, { timeout: 60_000, polling: 100 });
      const probe = (): Promise<Probe> => h.page.evaluate("(() => { const f = window.__letterFilm; return { state: f.state(), drawn: f.drawn.slice() }; })()");
      return { h, probe };
    }

    onFilm("film on, the swap happens and no whole place is drawn in a frame, before or after it", async () => {
      const { h, probe } = await open();
      try {
        await h.page.waitForFunction("window.__letterFilm.state() === 'live'", undefined, { timeout: 40_000, polling: 50 });
        await h.page.waitForTimeout(3000);
        const p = await probe();
        process.stderr.write(`film on ${look}: ${JSON.stringify(p)}\n`);
        expect(p.state).toBe("live");
        expect(p.drawn).toEqual([]);
      } finally {
        await h.close();
      }
    });

    onFilm("a stale film (off while the models load) warms the take at load, as with no film", async () => {
      const { h, probe } = await open((page) => page.route("**/film/code.json", (r) => r.fulfill({ status: 200, contentType: "application/json", body: '{"code":"stale"}' })));
      try {
        await h.page.waitForFunction("window.__letterFilm.state() === 'off'", undefined, { timeout: 30_000, polling: 50 });
        await h.page.waitForTimeout(3000);
        const p = await probe();
        process.stderr.write(`film stale ${look}: ${JSON.stringify(p)}\n`);
        expect(p.drawn).toEqual(MOMENTS.map((id) => ({ id, film: "off" })));
      } finally {
        await h.close();
      }
    });

    onFilm("a video that fails late (after the models load) warms the take once, before live draws, and never place by place", async () => {
      // The video's request waits, then fails: the film goes off once the page has made its scene with the film on.
      const { h, probe } = await open((page) =>
        page.route("**/*.mp4", async (r) => {
          await new Promise((res) => setTimeout(res, 6000));
          await r.fulfill({ status: 404, body: "" }).catch(() => undefined);
        }),
      );
      try {
        await h.page.waitForFunction("window.__letterFilm.state() === 'off'", undefined, { timeout: 40_000, polling: 50 });
        await h.page.waitForTimeout(4000);
        const p = await probe();
        process.stderr.write(`film late off ${look}: ${JSON.stringify(p)}\n`);
        expect(p.drawn).toEqual(MOMENTS.map((id) => ({ id, film: "off" })));
      } finally {
        await h.close();
      }
    });
  }
});
