// Page guard (needs `pnpm build`, a graphics card, ~10 s a look): the sidecar's warm list covers the take. Playing only the warm moments leaves the
// renderer with as many programs as playing every frame of the take, so nothing compiles in play after the video hands over to live. It runs the
// recorder's own cold measure (`?film-warm`), the way `stage-kit film --warm` does. A list that misses a place (the town at dawn, the brook or the second room)
// leaves programs to compile mid-take and fails here.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { openPage } from "../../src/checks/harness.ts";
import { serve } from "../../src/checks/serve.ts";
import { WARM_FLAG, frameMs } from "../../src/cli/film-record.ts";

const ROOT = path.resolve(import.meta.dirname, "../..");
const FPS = 30;
const FRAMES = 46 * FPS;
const hasCoast = existsSync(path.join(ROOT, "bars/02-letter/models/coast/out"));

describe("bar 02's warm list covers the take", () => {
  for (const look of ["take", "kit-sun"]) {
    it.skipIf(look === "kit-sun" && !hasCoast)(`${look}: the programs after its warm moments equal the programs after the whole take`, async () => {
      const warm = (JSON.parse(readFileSync(path.join(ROOT, "bars/02-letter/film", `${look}.json`), "utf8")) as { warm: number[] }).warm;
      const server = await serve(ROOT);
      const q = ["seek", "stage-test", "headless", ...(look === "take" ? [] : [`look=${look}`]), WARM_FLAG].join("&");
      const h = await openPage(`${server.url}/bars/02-letter/index.html?${q}`, { viewport: { width: 1096, height: 900 }, deviceScaleFactor: 1920 / 1064, hardwareGl: true });
      try {
        await h.page.waitForFunction("window.__stage !== undefined && window.__stage.state().views.length > 0 && window.__stage.state().pending.count === 0", undefined, { timeout: 60_000, polling: 100 });
        const programs = (): Promise<number> => h.stage<number>("programs");
        const cold = await programs();
        const moments = [...new Set(warm.map((w) => Math.round(w * FPS)))].sort((a, b) => a - b);
        await h.stage("seek", 0);
        for (const k of moments) if (k > 0) await h.stage("stepTo", frameMs(k));
        const afterWarm = await programs();
        // The whole take, from its start: a moment the list dropped must show here as programs built that the warm moments did not build. (The renderer
        // keeps its programs across the seek. Playing on from the last warm moment would only test the take's end.)
        await h.stage("seek", 0);
        for (let k = 1; k < FRAMES; k++) await h.stage("stepTo", frameMs(k));
        const afterTake = await programs();
        process.stderr.write(`film guard ${look}: ${cold} cold, ${afterWarm} after ${moments.length} warm moments, ${afterTake} after the whole take\n`);
        expect(afterWarm).toBeGreaterThan(cold);
        expect(afterWarm).toBe(afterTake);
      } finally {
        await h.close();
        await server.close();
      }
    }, 120_000);
  }
});

// The film's own paths on the real page (needs `pnpm build`, a graphics card and the recorded videos, ~15-40 s a case). `?film-probe` makes the page put
// the film's state and the take's whole warm-ups (scene/take.ts `WholeWarm`) on `window.__letterFilm`.
type Probe = { state: string; warms: { kind: string; t: number; film: string; lived: boolean }[]; built: string; skipWarm: unknown };
const hasVideo = (look: string): boolean => existsSync(path.join(ROOT, "bars/02-letter/film", `${look}.av1.mp4`));

describe("bar 02's film: no whole-place warm draw while the film is on, and an off film ends warmed", () => {
  for (const look of ["take", "kit-sun"]) {
    const skip = !hasVideo(look) || (look === "kit-sun" && !hasCoast);
    /** Opens the page with the film on and `route` set up first; resolves with the page and a reader of the probe. */
    async function open(route?: (page: import("playwright").Page) => Promise<unknown>) {
      const server = await serve(ROOT);
      const q = ["film-probe", ...(look === "take" ? [] : [`look=${look}`])].join("&");
      const h = await openPage("about:blank", { viewport: { width: 1096, height: 900 }, hardwareGl: true });
      if (route) await route(h.page);
      await h.page.goto(`${server.url}/bars/02-letter/index.html?${q}`);
      await h.page.waitForFunction("window.__letterFilm !== undefined", undefined, { timeout: 60_000, polling: 100 });
      const probe = (): Promise<Probe> => h.page.evaluate("(() => { const f = window.__letterFilm; return { state: f.state(), warms: f.warms.slice(), built: f.built(), skipWarm: f.skipWarm }; })()");
      return { h, server, probe };
    }

    it.skipIf(skip)(`${look}: film on, the swap happens and no whole place is drawn in a frame, before or after it`, async () => {
      const { h, server, probe } = await open();
      try {
        await h.page.waitForFunction("window.__letterFilm.state() === 'live'", undefined, { timeout: 40_000, polling: 50 });
        // The later places' build settles while live plays: it must end without drawing them.
        await h.page.waitForFunction("window.__letterFilm.built() === 'warm'", undefined, { timeout: 30_000, polling: 100 });
        await h.page.waitForTimeout(1000);
        const p = await probe();
        process.stderr.write(`film on ${look}: ${JSON.stringify(p)}\n`);
        expect(p.skipWarm).toBe(true);
        expect(p.state).toBe("live");
        expect(p.warms).toEqual([]);
      } finally {
        await h.close();
        await server.close();
      }
    }, 120_000);

    it.skipIf(skip)(`${look}: a stale film (off while the models load) warms the take at load, as with no film`, async () => {
      const { h, server, probe } = await open((page) => page.route("**/film/code.json", (r) => r.fulfill({ status: 200, contentType: "application/json", body: '{"code":"stale"}' })));
      try {
        await h.page.waitForFunction("window.__letterFilm.state() === 'off'", undefined, { timeout: 30_000, polling: 50 });
        await h.page.waitForTimeout(3000);
        const p = await probe();
        process.stderr.write(`film stale ${look}: ${JSON.stringify(p)}\n`);
        expect(p.skipWarm).toBe(false);
        expect(p.built).toBe("warm");
        expect(p.warms.map((w) => w.kind)).toEqual(["load"]);
      } finally {
        await h.close();
        await server.close();
      }
    }, 120_000);

    it.skipIf(skip)(`${look}: a video that fails late (after the models load) warms the take once, before live draws, and never place by place`, async () => {
      // The video's request waits, then fails: the film goes off once the page has made its scene with the film on.
      const { h, server, probe } = await open((page) =>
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
        expect(p.built).toBe("warm");
        expect(p.warms).toHaveLength(1);
        expect(["load", "off"]).toContain(p.warms[0]!.kind);
        expect(p.warms[0]!.lived).toBe(false);
      } finally {
        await h.close();
        await server.close();
      }
    }, 120_000);
  }
});
