// A film view whose scene fails while live would leave an empty box: the video takes its place back, at the moment live had reached.
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeBrowser, openPage } from "../../src/checks/harness.ts";
import { serve } from "../../src/checks/serve.ts";

const ROOT = path.resolve(import.meta.dirname, "../..");
const DIR = path.join(ROOT, "test-results/film-fail");
/** The video's length, s: long past the few seconds the test takes. */
const TAKE = 30;
let server: Awaited<ReturnType<typeof serve>>;

beforeAll(async () => {
  mkdirSync(DIR, { recursive: true });
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "lavfi", "-i", `color=c=red:s=96x64:r=5:d=${TAKE}`, "-c:v", "libsvtav1", "-preset", "12", "-g", "5", "-pix_fmt", "yuv420p", "-movflags", "+faststart", path.join(DIR, "take.mp4")], { stdio: ["ignore", "ignore", "ignore"] });
  writeFileSync(path.join(DIR, "take.json"), JSON.stringify({ take: TAKE, fps: 5, size: { w: 96, h: 64 }, look: "take", commit: "x", code: "x", warm: [] }));
  server = await serve(ROOT);
});
afterAll(async () => {
  await closeBrowser();
  await server.close();
});

describe("film: a view that fails while live", () => {
  it("hands its box back to the video", async () => {
    // The page itself breaks the scene, in the first frame that finds live up and the video away: on a busy machine live can fall behind and hand back by
    // itself within a few frames, before a look from outside.
    const breakLive = `(() => { const look = () => { if (window.__fx?.film.state() === 'live' && document.querySelector('#letter video').style.opacity === '0') window.__fx.fail = true; else requestAnimationFrame(look); }; requestAnimationFrame(look); })()`;
    const h = await openPage("about:blank", { viewport: { width: 320, height: 200 }, initScripts: [breakLive] });
    const said: string[] = [];
    h.page.on("console", (m) => said.push(m.text()));
    try {
      await h.page.goto(`${server.url}/test/pages/fixtures/film-fail.html`);
      await h.page.waitForFunction("window.__fx?.fail === true", undefined, { timeout: 20_000, polling: 50 });
      // The video is shown again only once its seek has landed.
      await h.page.waitForFunction("window.__fx.film.state() === 'video-final' && document.querySelector('#letter video').style.opacity === '1'", undefined, { timeout: 10_000, polling: 50 });
      expect(await h.page.evaluate("document.querySelector('#letter video').paused")).toBe(false);
      // It was the broken scene that handed back, not a slow frame.
      expect(said.filter((m) => m.includes("the film view failed while live"))).toHaveLength(1);
    } finally {
      await h.close();
    }
  });
});
