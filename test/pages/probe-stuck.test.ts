// The probe walk ends: a view it cannot finish (a scroll beat, a held view, a failed one, one that never loads) is named in the result, the walk goes
// on to the next, and a page with none of those is left alone. Before, the walk waited on such a view for ever and posted nothing.
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeBrowser, openPage } from "../../src/checks/harness.ts";
import type { PageHandle } from "../../src/checks/harness.ts";
import { createProbeServer } from "../../src/probe/server.ts";
import type { ProbeServer } from "../../src/probe/server.ts";

const ROOT = path.resolve(import.meta.dirname, "../..");
let server: ProbeServer;
let outDir: string;

beforeAll(async () => {
  outDir = await mkdtemp(path.join(os.tmpdir(), "stage-kit-stuck-"));
  server = await createProbeServer({ root: ROOT, port: 0, host: "127.0.0.1", outDir });
});
afterAll(async () => {
  await closeBrowser();
  await server.close();
  await rm(outDir, { recursive: true, force: true });
});

/** Makes the wall clock run 120 times as fast, so the walk's longest time comes in 5 s. The page's clock stays real: it runs on the frames' own times. */
const FAST_WALL = "const real = performance.now.bind(performance); performance.now = () => real() * 120;";
/** Makes the page's clock run 3 times as fast, by the times its frames are given: 50 ms a frame, the longest step the clock takes. */
const FAST_PAGE = "const ask = requestAnimationFrame.bind(window); window.requestAnimationFrame = (cb) => ask((t) => cb(t * 3));";
/** Makes the wall clock run 30 times as fast as the page's, as on a device far too slow for the page. */
const SLOW_DEVICE = "const real = performance.now.bind(performance); performance.now = () => real() * 30;";

type Result = { mode: string; views: string[]; notWalked?: { id: string; why: string }[]; error?: string };

/** Opens `url`, waits for the walk to post and reads the result file, then `after` reads the page. */
async function probe(url: string, init?: string, after?: (h: PageHandle) => Promise<unknown>): Promise<Result> {
  const h = await openPage(url, { viewport: { width: 320, height: 300 }, initScripts: init === undefined ? [] : [init] });
  try {
    await h.page.waitForFunction("window.__probeDone !== undefined || window.__probeError !== undefined", undefined, { timeout: 20_000 }).catch(() => undefined);
    expect(await h.page.evaluate("window.__probeError")).toBeUndefined();
    const done = await h.page.evaluate<{ file: string } | undefined>("window.__probeDone");
    expect(done, "the walk posted no result").toBeDefined();
    await after?.(h);
    return JSON.parse(await readFile(path.resolve(done!.file), "utf8")) as Result;
  } finally {
    await h.close();
  }
}

const stuck = (query: string, init?: string): Promise<Result> => probe(`${server.url}/test/pages/fixtures/stuck.html?stage-test&probe&${query}`, init);

describe("the probe walk ends", () => {
  it.each<[string, string, string?]>([
    ["scroll", "scroll beat"],
    ["held", "held", FAST_PAGE],
    ["held&calm", "held", FAST_PAGE],
    ["fail", "failed"],
    ["gone", "gone"],
  ])("?%s: names the view (%s) and walks the next one", async (query, why, init) => {
    const r = await stuck(query, init);
    expect(r.views).toEqual(["ok"]);
    expect(r.notWalked).toEqual([{ id: "odd", why }]);
  });

  it.each<[string, string, string[], string?]>([
    ["turn", "held while the next view plays a beat, on a device too slow for the page", ["odd", "ok"], SLOW_DEVICE],
    ["after", "held for longer than that, and walked after the next one", ["ok", "odd"], FAST_PAGE],
    ["done", "held once it has played", ["ok", "odd"]],
    ["eased", "a scroll beat the page eases to its end", ["odd", "ok"]],
    ["eased=on", "a scroll beat the page eases to its end and goes on from", ["odd", "ok"]],
    ["eased=short", "a scroll beat the page eases to a rounding step from its end", ["odd", "ok"]],
    ["intro", "taken away once it has played", ["odd", "ok"]],
  ])("?%s: walks a view that is %s", async (query, _what, views, init) => {
    const r = await stuck(query, init);
    expect(r).not.toHaveProperty("notWalked");
    expect(r.views).toEqual(views);
  });

  it.each([
    ["mid", "a beat the walk pressed plays to its end on the second try, and the recorded pointer plays once"],
    ["after&touch", "the recorded pointer waits until the scene is there to hear it"],
  ])("?%s: %s", async (query) => {
    let saw: unknown;
    const r = await probe(`${server.url}/test/pages/fixtures/stuck.html?stage-test&probe&${query}`, FAST_PAGE, async (h) => (saw = await h.page.evaluate("window.oddSaw")));
    expect(r).not.toHaveProperty("notWalked");
    expect(r.views).toEqual(["ok", "odd"]);
    expect(saw).toEqual({ pointers: 2, held: 0, p: 1 });
  });

  it("a view that never loads ends at the walk's longest time, and the views after it are named too", async () => {
    const r = await stuck("load", FAST_WALL);
    expect(r.views).toEqual([]);
    expect(r.notWalked).toEqual([{ id: "odd", why: "longest time" }, { id: "ok", why: "longest time" }]);
  });

  it("a page that never puts a view on its stage posts a result that says so", async () => {
    const r = await stuck("none", FAST_WALL);
    expect(r.mode).toBe("views");
    expect(r.views).toEqual([]);
    expect(r.error).toBe("no view came up on a stage");
  });

  it("the CLI names what was not walked and gives no verdict on that run", async () => {
    const out = await mkdtemp(path.join(os.tmpdir(), "stage-kit-stuck-cli-"));
    const cli = spawn(process.execPath, ["dist/src/cli/stage-kit.js", "probe", "test/pages/fixtures/stuck.html", "--port", "0", "--out", out], { cwd: ROOT });
    try {
      let text = "";
      cli.stdout.on("data", (c: Buffer) => (text += c.toString()));
      await expect.poll(() => text, { timeout: 10_000 }).toContain("Waiting");
      // The fixture's switch goes on the printed address.
      await probe(/^http:.*$/m.exec(text)![0] + "&fail");
      await expect.poll(() => text, { timeout: 10_000 }).toContain("window heights");
      expect(text).toContain("not walked: odd (failed)");
      expect(text).toMatch(/dropShare .* no verdict\n/);
      expect(text).not.toMatch(/PASS|bar: 0\) FAIL/);
    } finally {
      cli.kill();
      await rm(out, { recursive: true, force: true });
    }
  });
});
