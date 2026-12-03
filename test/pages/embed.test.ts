import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeBrowser, openPage } from "../../src/checks/harness.ts";
import type { PageHandle } from "../../src/checks/harness.ts";
import { serve } from "../../src/checks/serve.ts";
import { waitFrames } from "../../src/checks/check.ts";
import { record } from "../../src/cli/record.ts";

const ROOT = path.resolve(import.meta.dirname, "../..");
const PAGE = "test/pages/fixtures/embed.html";
let server: Awaited<ReturnType<typeof serve>>;
const tmp: string[] = [];

beforeAll(async () => {
  server = await serve(ROOT);
});
afterAll(async () => {
  await closeBrowser();
  await server.close();
  for (const d of tmp) rmSync(d, { recursive: true, force: true });
});

async function open(): Promise<PageHandle> {
  const h = await openPage(`${server.url}/${PAGE}?stage-test&headless`, { viewport: { width: 960, height: 540 } });
  await h.page.waitForFunction("window.__stage !== undefined", undefined, { timeout: 15_000, polling: 100 });
  await waitFrames(h, 3);
  return h;
}

/** The drawing buffer at the middle of the view, [r, g, b, a], after the page is put at beat 0, `t` seconds in. */
async function middle(h: PageHandle, t: number): Promise<number[]> {
  await h.stage("seekScene", "tint", 0, t);
  return h.page.evaluate(() => {
    const s = (window as unknown as { __stage: { state(): { views: { box: { x: number; y: number; w: number; h: number } }[] } } }).__stage.state();
    const b = s.views[0]!.box;
    const canvas = document.querySelector("canvas") as HTMLCanvasElement;
    const gl = canvas.getContext("webgl2") as WebGL2RenderingContext;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const out = new Uint8Array(4);
    // The canvas starts a margin above the window: map the box middle (window CSS px) through the canvas's own box, as fixtures/pixels.ts does.
    const r = canvas.getBoundingClientRect();
    const bx = Math.floor((Math.round(b.x + b.w / 2) - r.left) * (canvas.width / r.width));
    const by = canvas.height - 1 - Math.floor((Math.round(b.y + b.h / 2) - r.top) * (canvas.height / r.height));
    gl.readPixels(bx, by, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, out);
    return Array.from(out);
  });
}

const dirOf = (): string => {
  const d = mkdtempSync(path.join(os.tmpdir(), "stage-kit-record-"));
  tmp.push(d);
  return d;
};
const read = (dir: string): Buffer[] =>
  readdirSync(dir)
    .filter((f) => f.endsWith(".png"))
    .sort()
    .map((f) => readFileSync(path.join(dir, f)));

describe("a plain page", () => {
  it("a three-line module script draws its scene: red at the start of the cue, blue at its end", async () => {
    const h = await open();
    try {
      // The page's own html has exactly the three lines of script.
      const html = readFileSync(path.join(ROOT, PAGE), "utf8");
      const script = /<script type="module">([\s\S]*?)<\/script>/.exec(html)?.[1] ?? "";
      expect(script.split("\n").filter((l) => l.trim() !== "")).toHaveLength(3);
      const start = await middle(h, 0);
      const end = await middle(h, 1);
      expect(start[3]).toBe(255);
      expect(start[0]).toBeGreaterThan(start[2] ?? 0);
      expect(end[2]).toBeGreaterThan(end[0] ?? 0);
    } finally {
      await h.close();
    }
  });

  it("mountScene shares one stage and its disposer takes the view off again", async () => {
    const h = await open();
    try {
      // A string, so the test runner does not rewrite the page's own dynamic imports.
      const out = await h.page.evaluate(`(async () => {
        const { mountScene } = await import("/dist/src/embed.js");
        const { scene } = await import("/dist/test/pages/fixtures/embed-scene.js");
        const ids = () => window.__stage.state().views.map((v) => v.id);
        const el = document.createElement("div");
        document.body.appendChild(el);
        const off = mountScene(el, { ...scene, id: "second", sheet: { ...scene.sheet, scene: "second" } });
        const during = ids();
        const canvases = document.querySelectorAll("canvas").length;
        off();
        off();
        return { during, canvases, after: ids() };
      })()`);
      expect(out).toEqual({ during: ["tint", "second"], canvases: 1, after: ["tint"] });
    } finally {
      await h.close();
    }
  });
});

describe("record", () => {
  it("writes 24 identical PNGs across two runs for the same range (same pixels every time)", async () => {
    const [a, b] = [dirOf(), dirOf()];
    const first = await record({ root: ROOT, page: PAGE, scene: "tint", out: a, frames: 24 });
    const second = await record({ root: ROOT, page: PAGE, scene: "tint", out: b, frames: 24 });
    expect(first.frames).toBe(24);
    expect(second.frames).toBe(24);
    const [x, y] = [read(a), read(b)];
    expect(x).toHaveLength(24);
    expect(y).toHaveLength(24);
    x.forEach((buf, i) => expect(buf.equals(y[i] as Buffer), `frame ${i}`).toBe(true));
    // The frames differ from each other, so identical runs are not identical blanks.
    expect(x[0]!.equals(x[23] as Buffer)).toBe(false);
    expect(readdirSync(a).filter((f) => f.endsWith(".png"))[0]).toBe("00000.png");
  }, 140_000);

  it("--handoff writes identical PNGs across two runs over the same range, on a view with grain (the frame index is seeded from the run's p)", async () => {
    const [a, b] = [dirOf(), dirOf()];
    const page = "test/pages/fixtures/faults/endpoint-identity.html?ok";
    await record({ root: ROOT, page, handoff: "crossfade", out: a, frames: 6 });
    await record({ root: ROOT, page, handoff: "crossfade", out: b, frames: 6 });
    const [x, y] = [read(a), read(b)];
    expect(x).toHaveLength(6);
    expect(y).toHaveLength(6);
    x.forEach((buf, i) => expect(buf.equals(y[i] as Buffer), `frame ${i}`).toBe(true));
    // The run moves from A to B, so the first and last frames differ.
    expect(x[0]!.equals(x[5] as Buffer)).toBe(false);
  }, 140_000);

  it("writes clip.mp4 when ffmpeg is on the PATH, and says there is no clip when it is not", async () => {
    const d = dirOf();
    const r = await record({ root: ROOT, page: PAGE, scene: "tint", out: d, frames: 4 });
    const has = spawnSync("ffmpeg", ["-version"], { stdio: "ignore" }).status === 0;
    expect(r.clip !== null).toBe(has);
    if (has) expect(existsSync(path.join(d, "clip.mp4"))).toBe(true);
  }, 60_000);

  it("records a hand-off at a pinned progress, frame by frame", async () => {
    const d = dirOf();
    const r = await record({ root: ROOT, page: "test/pages/fixtures/handoff.html", handoff: "crossfade", out: d, frames: 3, size: { w: 1200, h: 420 } });
    expect(r.frames).toBe(3);
    const files = read(d);
    expect(files).toHaveLength(3);
    // p = 0 is red (A), a third of the way is a mix: the frames differ.
    expect(files[0]!.equals(files[2] as Buffer)).toBe(false);
  }, 60_000);

  it("deletes only the frames and the clip it wrote before: an unrelated file and folder in --out stay, and a stale frame goes", async () => {
    const d = dirOf();
    writeFileSync(path.join(d, "notes.txt"), "keep me");
    mkdirSync(path.join(d, "sub"));
    writeFileSync(path.join(d, "sub", "inner.txt"), "keep me too");
    writeFileSync(path.join(d, "00099.png"), "stale frame");
    writeFileSync(path.join(d, "clip.mp4"), "stale clip");
    await record({ root: ROOT, page: PAGE, scene: "tint", out: d, frames: 2 });
    expect(existsSync(path.join(d, "notes.txt"))).toBe(true);
    expect(existsSync(path.join(d, "sub", "inner.txt"))).toBe(true);
    expect(readFileSync(path.join(d, "notes.txt"), "utf8")).toBe("keep me");
    expect(readFileSync(path.join(d, "sub", "inner.txt"), "utf8")).toBe("keep me too");
    expect(existsSync(path.join(d, "00099.png"))).toBe(false);
    expect(readFileSync(path.join(d, "00000.png")).subarray(1, 4).toString()).toBe("PNG");
  }, 60_000);

  it("rejects an fps of 0 or less and a size with a side below 1, before it opens a page", async () => {
    await expect(record({ root: ROOT, page: PAGE, scene: "tint", out: dirOf(), fps: 0 })).rejects.toThrow(/--fps 0 is not above 0/);
    await expect(record({ root: ROOT, page: PAGE, scene: "tint", out: dirOf(), fps: -24 })).rejects.toThrow(/--fps/);
    await expect(record({ root: ROOT, page: PAGE, scene: "tint", out: dirOf(), size: { w: 0, h: 540 } })).rejects.toThrow(/--size 0x540/);
  });

  it("refuses to run with both or neither of --scene and --handoff", async () => {
    await expect(record({ root: ROOT, page: PAGE, out: dirOf() })).rejects.toThrow(/--scene <id> or --handoff <id>/);
    await expect(record({ root: ROOT, page: PAGE, scene: "tint", handoff: "x", out: dirOf() })).rejects.toThrow(/--scene <id> or --handoff <id>/);
  });
});
