import { chmodSync, existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { encodeClip } from "../../src/cli/record.ts";

const PATH_WAS = process.env["PATH"] ?? "";
let dir: string;

beforeEach(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), "clip-"));
  // Only this folder: there is no ffmpeg unless a test writes a stand-in here.
  process.env["PATH"] = dir;
});
afterEach(() => {
  process.env["PATH"] = PATH_WAS;
  rmSync(dir, { recursive: true, force: true });
});

const standIn = (body: string): void => {
  writeFileSync(path.join(dir, "ffmpeg"), `#!/bin/sh\n${body}\n`);
  chmodSync(path.join(dir, "ffmpeg"), 0o755);
};

describe("record's clip", () => {
  it("is written by ffmpeg", () => {
    standIn('for out; do :; done\nprintf clip > "$out"');
    expect(encodeClip(dir, 24, 2)).toEqual({ clip: path.join(dir, "clip.mp4") });
  });

  it("says ffmpeg is not there only when it is not", () => {
    expect(encodeClip(dir, 24, 2)).toEqual({ clip: null, noClip: "ffmpeg is not on the PATH", failed: false });
  });

  it("says ffmpeg failed when it did, and leaves no half clip", () => {
    standIn('for out; do :; done\nprintf half > "$out"\nexit 3');
    expect(encodeClip(dir, 24, 2)).toEqual({ clip: null, noClip: "ffmpeg failed with status 3", failed: true });
    expect(existsSync(path.join(dir, "clip.mp4"))).toBe(false);
  });

  it("says no frame was recorded, without running ffmpeg", () => {
    standIn("exit 3");
    expect(encodeClip(dir, 24, 0)).toEqual({ clip: null, noClip: "no frame was recorded", failed: false });
  });
});
