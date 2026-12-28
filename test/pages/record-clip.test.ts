// `stage-kit record` says why there is no clip, and fails when ffmpeg did: with a stand-in ffmpeg that answers `-version` and fails at the work.
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const ROOT = path.resolve(import.meta.dirname, "../..");
let dir: string;

beforeAll(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), "stage-kit-clip-"));
  writeFileSync(path.join(dir, "ffmpeg"), '#!/bin/sh\n[ "$1" = "-version" ] && exit 0\nfor out; do :; done\nprintf half > "$out"\nexit 3\n');
  chmodSync(path.join(dir, "ffmpeg"), 0o755);
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe("stage-kit record", () => {
  it("an ffmpeg that failed is named as that, exits 1 and leaves no clip", () => {
    const out = path.join(dir, "out");
    const r = spawnSync(process.execPath, ["dist/src/cli/stage-kit.js", "record", "test/pages/fixtures/embed.html", "--scene", "tint", "--frames", "2", "--out", out], {
      cwd: ROOT,
      encoding: "utf8",
      env: { ...process.env, PATH: dir + path.delimiter + process.env["PATH"] },
      timeout: 60_000,
    });
    expect(r.stdout).toContain("recorded 2 frames");
    expect(r.stdout).toContain("no clip (ffmpeg failed with status 3)");
    expect(r.status).toBe(1);
    expect(existsSync(path.join(out, "clip.mp4"))).toBe(false);
  }, 90_000);
});
