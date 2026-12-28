import { execFileSync } from "node:child_process";
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { filmRecord } from "../../src/cli/film-record.ts";
import type { Codec } from "../../src/cli/film-record.ts";
import { filmCodeOf } from "../../src/film/code.ts";

// The encode step of `stage-kit film`, with a stand-in for ffmpeg: what the two videos and the sidecar beside them hold after one codec, both, or
// a stopped encode. Frames and the warm pass are made by hand, so no browser is needed.

/** 3 frames. */
const TAKE = 0.1;
const PATH_WAS = process.env["PATH"] ?? "";
let root: string;
let framesDir: string;

const film = (name: string): string => path.join(root, "bars/b/film", name);
const read = (name: string): string => readFileSync(film(name), "utf8");
const encode = (codec: Codec) => filmRecord({ root, page: "bars/b/index.html", take: TAKE, framesDir, encode: codec });
const frame = (k: number): string => path.join(framesDir, `0000${k}.png`);
/** A file with a PNG's size in the place a PNG has it. */
const png = (): Buffer => {
  const b = Buffer.alloc(24);
  b.writeUInt32BE(4, 16);
  b.writeUInt32BE(4, 20);
  return b;
};

beforeEach(async () => {
  root = mkdtempSync(path.join(os.tmpdir(), "encode-"));
  framesDir = path.join(root, "frames");
  for (const d of ["bars/b/film", "node_modules/three", "bin", "frames"]) mkdirSync(path.join(root, d), { recursive: true });
  writeFileSync(path.join(root, "node_modules/three/package.json"), '{"version":"0.170.0"}');
  writeFileSync(path.join(root, "bars/b/index.html"), "<p>take</p>");
  for (const args of [["init", "-q"], ["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "--allow-empty", "-m", "x"]]) execFileSync("git", args, { cwd: root });
  // The stand-in writes its last argument, the output; with FFMPEG_STOPS it leaves half a file there and fails.
  writeFileSync(path.join(root, "bin/ffmpeg"), '#!/bin/sh\nfor out; do :; done\nif [ -n "$FFMPEG_STOPS" ]; then printf half > "$out"; exit 1; fi\nprintf new > "$out"\n');
  chmodSync(path.join(root, "bin/ffmpeg"), 0o755);
  process.env["PATH"] = path.join(root, "bin") + path.delimiter + PATH_WAS;
  // A first run on an empty folder saves what its frames are to be of; frames with no such note are thrown away. Then the frames and the warm pass.
  await expect(encode("av1")).rejects.toThrow(/only 0 of 3 frames/);
  for (let k = 0; k < 3; k++) writeFileSync(frame(k), png());
  const meta = JSON.parse(readFileSync(path.join(framesDir, "meta.json"), "utf8")) as object;
  writeFileSync(path.join(framesDir, "warm.json"), JSON.stringify({ ...meta, baseline: 0, warm: [0] }));
  // An earlier recording of the same code, as after a re-bake of the models.
  for (const codec of ["av1", "h264"]) writeFileSync(film(`take.${codec}.mp4`), "old");
  writeFileSync(film("take.json"), JSON.stringify({ code: filmCodeOf(root, "b"), warm: [9] }));
});
afterEach(() => {
  process.env["PATH"] = PATH_WAS;
  delete process.env["FFMPEG_STOPS"];
  rmSync(root, { recursive: true, force: true });
});

describe("stage-kit film --encode", () => {
  it("one codec leaves no sidecar, as the other video is still the old recording; the second codec writes it", async () => {
    const first = await encode("av1");
    expect(first.sidecar).toBeNull();
    expect(existsSync(film("take.json")), "a sidecar over one new video and one old one").toBe(false);
    expect([read("take.av1.mp4"), read("take.h264.mp4")]).toEqual(["new", "old"]);
    const second = await encode("h264");
    expect(second.sidecar).toBe(film("take.json"));
    expect(JSON.parse(read("take.json"))).toMatchObject({ code: filmCodeOf(root, "b"), warm: [0], fps: 30, size: { w: 4, h: 4 } });
    expect(read("take.h264.mp4")).toBe("new");
  });

  it("a stopped encode leaves the old video and sidecar as they were, and no half file", async () => {
    const before = read("take.json");
    process.env["FFMPEG_STOPS"] = "1";
    await expect(encode("av1")).rejects.toThrow(/ffmpeg av1 failed with status 1/);
    expect(read("take.av1.mp4")).toBe("old");
    expect(read("take.json")).toBe(before);
    expect(readdirSync(path.join(root, "bars/b/film")).sort()).toEqual(["take.av1.mp4", "take.h264.mp4", "take.json"]);
  });

  it("a codec encoded before a frame was recorded again does not count", async () => {
    await encode("av1");
    rmSync(frame(2));
    await expect(encode("h264")).rejects.toThrow(/only 2 of 3 frames/);
    writeFileSync(frame(2), png());
    expect((await encode("h264")).sidecar).toBeNull();
    expect(existsSync(film("take.json"))).toBe(false);
  });

  it("a video that is gone counts as not encoded, though its codec was", async () => {
    await encode("av1");
    rmSync(film("take.av1.mp4"));
    expect((await encode("h264")).sidecar).toBeNull();
    expect((await encode("av1")).sidecar).toBe(film("take.json"));
  });

  it("a codec encoded into another checkout does not count: the frames dir is shared, the videos are not", async () => {
    await encode("av1");
    const other = mkdtempSync(path.join(os.tmpdir(), "encode-other-"));
    try {
      cpSync(root, other, { recursive: true });
      writeFileSync(path.join(other, "bars/b/film/take.av1.mp4"), "old");
      const there = (codec: Codec) => filmRecord({ root: other, page: "bars/b/index.html", take: TAKE, framesDir, encode: codec });
      expect((await there("h264")).sidecar).toBeNull();
      expect((await there("av1")).sidecar).toBe(path.join(other, "bars/b/film/take.json"));
    } finally {
      rmSync(other, { recursive: true, force: true });
    }
  });
});
