// The recorder and the film checks on a stand-in page: `window.__stage` is a stub that refuses a time past the take, so no bar, build or video is
// needed. It holds the recorder to the rate it was asked for, and both to what they say of a page with no film box.
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { measureSeam } from "../../src/checks/film.ts";
import { closeBrowser } from "../../src/checks/harness.ts";
import { serve } from "../../src/checks/serve.ts";
import { filmRecord } from "../../src/cli/film-record.ts";
import { NO_FILM_BOX } from "../../src/film/recording.ts";
import { ROOT } from "./rig.ts";

const TAKE = 0.2;
let root: string;

const page = (box: string): string => `<!doctype html><html><head></head><body>${box}<script>
const at = (ms) => { if (ms >= ${TAKE * 1000}) throw new Error("a time past the take: " + ms + " ms"); };
window.__stage = { state: () => ({ views: [{}], pending: { count: 0 } }), seek: at, stepTo: at, programs: () => 1 };
</script></body></html>`;

beforeAll(() => {
  root = mkdtempSync(path.join(os.tmpdir(), "record-"));
  mkdirSync(path.join(root, "bars/b/film"), { recursive: true });
  mkdirSync(path.join(root, "node_modules/three"), { recursive: true });
  writeFileSync(path.join(root, "node_modules/three/package.json"), '{"version":"0.170.0"}');
  writeFileSync(path.join(root, "bars/b/index.html"), page('<div id="letter" style="width:40px;height:30px"></div>'));
  writeFileSync(path.join(root, "bars/b/bare.html"), page('<div id="other"></div>'));
  writeFileSync(path.join(root, "bars/b/film/take.json"), JSON.stringify({ take: TAKE, fps: 30, warm: [], code: "x" }));
});
afterAll(async () => {
  await closeBrowser();
  rmSync(root, { recursive: true, force: true });
});

describe("stage-kit film on a stand-in page", () => {
  it("asks for frame k at k / fps at another rate than 30, in the frames and in the warm pass", async () => {
    const framesDir = path.join(root, "frames");
    const run = { root, page: "bars/b/index.html", fps: 60, take: TAKE, framesDir };
    expect((await filmRecord({ ...run, budgetS: 600 })).frames).toBe(12);
    expect(readdirSync(framesDir).filter((f) => f.endsWith(".png"))).toHaveLength(12);
    await filmRecord({ ...run, warm: true });
  });

  it("a page with no film box is told whose page the command is written for", async () => {
    await expect(filmRecord({ root, page: "bars/b/bare.html", take: TAKE, framesDir: path.join(root, "bare"), budgetS: 600 })).rejects.toThrow(`film: ${NO_FILM_BOX}`);
    const server = await serve(root);
    try {
      await expect(measureSeam(`${server.url}/bars/b/bare.html`, "take", path.join(root, "bars/b/bare.html"))).rejects.toThrow(NO_FILM_BOX);
    } finally {
      await server.close();
    }
  });

  it("the command answers a rate it cannot record at with its usage, as any other bad argument", () => {
    const r = spawnSync(process.execPath, [path.join(ROOT, "dist/src/cli/stage-kit.js"), "film", "bars/b/index.html", "--fps", "24"], { cwd: root, encoding: "utf8" });
    expect([r.status, r.stdout]).toEqual([2, ""]);
    expect(r.stderr).toMatch(/^film: --fps 24 does not divide 60.*\nusage: stage-kit film/);
  });
});
