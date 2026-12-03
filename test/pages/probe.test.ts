import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeBrowser, openPage } from "../../src/checks/harness.ts";
import { limitsFor } from "../../src/probe/sampler.ts";
import { createProbeServer, headersFromVercel } from "../../src/probe/server.ts";
import type { ProbeServer } from "../../src/probe/server.ts";

const ROOT = path.resolve(import.meta.dirname, "../..");
let server: ProbeServer;
let outDir: string;
const FIELDS = ["p50", "p95", "dropShare", "frames", "longTasks", "renderer", "dpr", "scale", "device", "page", "at", "limits", "longTaskSource", "mode", "views"];

beforeAll(async () => {
  outDir = await mkdtemp(path.join(os.tmpdir(), "stage-kit-probe-"));
  server = await createProbeServer({ root: ROOT, port: 0, host: "127.0.0.1", outDir });
});
afterAll(async () => {
  await closeBrowser();
  await server.close();
  await rm(outDir, { recursive: true, force: true });
});

async function walk(query: string, page = "two-views.html"): Promise<void> {
  const h = await openPage(`${server.url}/test/pages/fixtures/${page}?${query}`, { viewport: { width: 1280, height: 800 } });
  try {
    await h.page.waitForFunction("window.__probeDone !== undefined || window.__probeError !== undefined", undefined, { timeout: 60_000 });
    expect(await h.page.evaluate("window.__probeError")).toBeUndefined();
  } finally {
    await h.close();
  }
}

describe("the probe", () => {
  it("walks the two-view fixture and writes one result with every field", async () => {
    await walk("stage-test&probe&device=Test%20Phone");
    const files = await readdir(outDir);
    expect(files).toHaveLength(1);
    expect(files[0]).toMatch(/^\d{4}-\d{2}-\d{2}-test-phone-two-views\.json$/);
    const r = JSON.parse(await readFile(path.join(outDir, files[0]!), "utf8")) as Record<string, unknown>;
    for (const f of FIELDS) expect(r, f).toHaveProperty(f);
    expect(r["frames"]).toBeGreaterThan(0);
    expect(r["page"]).toBe("two-views");
    expect(r["device"]).toBe("test-phone");
    expect(r["limits"]).toEqual(expect.arrayContaining(["frame intervals, not GPU time", "one device"]));
    expect(["observer", "frame-gap"]).toContain(r["longTaskSource"]);
    expect(r["renderer"]).not.toBe("");
    // A views-mode result carries the render caps, so a phone result file answers whether multisampled float was made.
    expect(r["mode"]).toBe("views");
    expect(r["caps"]).toEqual({ float: expect.any(Boolean), samples: expect.any(Number) });
    // A views walk jumps from view to view, so its largest scroll step is left out of the file.
    expect(r).not.toHaveProperty("maxScrollStep");
    // Every result logs the three window heights at sample start and end (the fixture's viewport is 800 tall).
    const at = { clientHeight: 800, innerHeight: 800, visualViewport: 800 };
    expect(r["heights"]).toEqual({ start: at, end: at });
  });

  it("waits for a stage created after an await, then walks both views", async () => {
    // The root and the relative page path are the ones the CLI uses: the repo root, the page by its path under it.
    await walk("stage-test&probe&device=Late", "late-stage.html");
    const file = (await readdir(outDir)).find((f) => f.includes("-late-"));
    expect(file).toBeDefined();
    const r = JSON.parse(await readFile(path.join(outDir, file!), "utf8")) as Record<string, unknown>;
    expect(r["mode"]).toBe("views");
    expect(r["views"]).toEqual(["a", "b"]);
    expect(r["page"]).toBe("late-stage");
  });

  it("plays the page's recorded input log at an input beat, and sweeps each hand-off", async () => {
    // seek.html loads one `input` event for its live view (?walk). Its third beat waits for that input; without the press the walk stops there with p 0.
    const read = async (query: string, page: string): Promise<{ beat: number; p: number[]; hand: { p: number }[] }> => {
      const h = await openPage(`${server.url}/test/pages/fixtures/${page}?${query}`, { viewport: { width: 1280, height: 800 } });
      try {
        await h.page.waitForFunction("window.__probeDone !== undefined || window.__probeError !== undefined", undefined, { timeout: 60_000 });
        expect(await h.page.evaluate("window.__probeError")).toBeUndefined();
        const st = await h.page.evaluate<{ views: { id: string; beat: number; p: number[] }[]; handoffs: { p: number }[] }>("window.__stage.state()");
        const v = st.views[0]!;
        return { beat: v.beat, p: v.p, hand: st.handoffs };
      } finally {
        await h.close();
      }
    };
    const played = await read("stage-test&probe&walk&device=Walk", "seek.html");
    expect(played.beat).toBe(2);
    expect(played.p[2]).toBe(1);
    // The same page with no recorded input: the walk stops at the input beat, which has not moved.
    const waiting = await read("stage-test&probe&device=Walk", "seek.html");
    expect(waiting.beat).toBe(2);
    expect(waiting.p[2]).toBe(0);
    // handoff.html runs a 30 s hand-off: a walk that did not sweep it would leave it near the start.
    const swept = await read("stage-test&probe&device=Hand", "handoff.html");
    expect(swept.hand[0]!.p).toBe(1);
  });

  it("writes the limits itself and rejects a result without a valid longTaskSource", async () => {
    const good = Object.fromEntries(FIELDS.map((f) => [f, 1]));
    const post = (body: object): Promise<Response> => fetch(`${server.url}/probe?device=Direct&page=direct`, { method: "POST", body: JSON.stringify(body) });
    expect((await post({ ...good, mode: "views" })).status).toBe(400);
    expect((await post({ ...good, mode: "views", longTaskSource: "guess" })).status).toBe(400);
    expect((await post({ ...good, longTaskSource: "observer" })).status).toBe(400);
    const ok = await post({ ...good, mode: "scroll", longTaskSource: "frame-gap", limits: ["client says nothing"] });
    expect(ok.status).toBe(200);
    const file = (await readdir(outDir)).find((f) => f.includes("-direct-"));
    const r = JSON.parse(await readFile(path.join(outDir, file!), "utf8")) as { limits: string[] };
    expect(r.limits).toEqual(limitsFor("frame-gap"));
  });

  it("never overwrites: a second result gets -2", async () => {
    await walk("stage-test&probe&device=Test%20Phone");
    const files = (await readdir(outDir)).filter((f) => f.includes("-test-phone-"));
    expect(files).toHaveLength(2);
    expect(files.some((f) => /-two-views\.json$/.test(f))).toBe(true);
    expect(files.some((f) => /-two-views-2\.json$/.test(f))).toBe(true);
  });

  it("probes a page with no stage by scrolling it", async () => {
    await walk("probe&device=Plain");
    const files = await readdir(outDir);
    const plain = files.find((f) => f.includes("-plain-"));
    expect(plain).toBeDefined();
    const r = JSON.parse(await readFile(path.join(outDir, plain!), "utf8")) as { frames: number; mode: string; maxScrollStep: number };
    expect(r.frames).toBeGreaterThan(0);
    expect(r.mode).toBe("scroll");
    // Scroll mode keeps the step: the walk's own pace, one 800 px window over 60 frames (walk.ts SCROLL_FRAMES_PER_SCREEN).
    expect(r.maxScrollStep).toBeGreaterThanOrEqual(800 / 60 - 0.5);
  });

  it("hand mode: the page does not scroll itself, and the result's maxScrollStep is the largest step the hand made", async () => {
    // The test stands in for the hand: one absolute scroll position per frame, round a fixed cycle. Its steps are 10, 25, 90, 40, 40, 90, 25, 10.
    let stageMargin = -1;
    const h = await openPage(`${server.url}/test/pages/fixtures/two-views.html?stage-test&probe&hand&device=Hand`, { viewport: { width: 1280, height: 800 } });
    try {
      await h.page.evaluate(() => {
        const cycle = [0, 10, 35, 125, 165, 125, 35, 10];
        let i = 0;
        const tick = (): void => {
          window.scrollTo(0, cycle[i % cycle.length] as number);
          i++;
          if ((window as unknown as { __probeDone?: unknown }).__probeDone === undefined) requestAnimationFrame(tick); // motion-kit:not-motion
        };
        requestAnimationFrame(tick); // motion-kit:not-motion
      });
      // The walk samples for SAMPLE_MS (10 s) of page time.
      await h.page.waitForFunction("window.__probeDone !== undefined || window.__probeError !== undefined", undefined, { timeout: 60_000 });
      expect(await h.page.evaluate("window.__probeError")).toBeUndefined();
      stageMargin = (await h.stage<{ margin: number }>("state")).margin;
    } finally {
      await h.close();
    }
    const file = (await readdir(outDir)).find((f) => f.endsWith("-hand-two-views.json"));
    expect(file).toBeDefined();
    const r = JSON.parse(await readFile(path.join(outDir, file!), "utf8")) as Record<string, unknown>;
    expect(r["mode"]).toBe("hand");
    expect(r["maxScrollStep"]).toBe(90);
    expect(r["views"]).toEqual([]);
    // About 10 s of frames: at 60 Hz that is about 600, so more than 300 is a run that sampled, not one that stopped early.
    expect(r["frames"]).toBeGreaterThan(300);
    // The result records the margin the stage ran with (the stage default here), whatever its value.
    expect(r["margin"]).toBe(stageMargin);
    expect(r["heights"]).toEqual({ start: expect.objectContaining({ innerHeight: 800 }), end: expect.objectContaining({ innerHeight: 800 }) });
  }, 90_000);

  it("does not inject the walk without ?probe", async () => {
    const html = await (await fetch(`${server.url}/test/pages/fixtures/two-views.html?stage-test`)).text();
    expect(html).not.toContain("__stage-kit/walk.js");
  });
});

describe("a custom walk and header rules", () => {
  it("serves the --walk module as walk.js and still injects it only with ?probe", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "stage-kit-walk-"));
    try {
      await writeFile(path.join(dir, "mine.mjs"), "export const mine = 1;\n");
      await writeFile(path.join(dir, "index.html"), "<html><body>x</body></html>");
      const s = await createProbeServer({ root: dir, port: 0, host: "127.0.0.1", outDir: path.join(dir, "out"), walk: path.join(dir, "mine.mjs") });
      try {
        expect(await (await fetch(`${s.url}/__stage-kit/walk.js`)).text()).toBe("export const mine = 1;\n");
        expect(await (await fetch(`${s.url}/__stage-kit/sampler.js`)).text()).toContain("createSampler");
        expect(await (await fetch(`${s.url}/index.html?probe`)).text()).toContain("__stage-kit/walk.js");
        expect(await (await fetch(`${s.url}/index.html`)).text()).not.toContain("__stage-kit/walk.js");
      } finally {
        await s.close();
      }
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("applies a vercel.json header rule to the file it names and to a (.*) prefix, and to nothing else", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "stage-kit-headers-"));
    try {
      await mkdir(path.join(dir, "assets"));
      await writeFile(path.join(dir, "a.glb"), "x");
      await writeFile(path.join(dir, "assets", "b.glb"), "x");
      await writeFile(path.join(dir, "c.glb"), "x");
      const rules = { headers: [{ source: "/a.glb", headers: [{ key: "Content-Encoding", value: "br" }] }, { source: "/assets/(.*)", headers: [{ key: "Content-Encoding", value: "br" }] }] };
      const s = await createProbeServer({ root: dir, port: 0, host: "127.0.0.1", outDir: path.join(dir, "out"), headers: headersFromVercel(rules) });
      try {
        const enc = async (p: string): Promise<string | null> => (await fetch(`${s.url}${p}`)).headers.get("content-encoding");
        expect(await enc("/a.glb")).toBe("br");
        expect(await enc("/assets/b.glb")).toBe("br");
        expect(await enc("/c.glb")).toBeNull();
      } finally {
        await s.close();
      }
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
