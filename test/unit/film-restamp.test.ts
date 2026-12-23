import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { filmRestamp, restampMoments } from "../../src/cli/film-restamp.ts";
import type { RestampParts } from "../../src/cli/film-restamp.ts";
import { filmCodeOf } from "../../src/film/code.ts";

let root: string;
const PAGE = "bars/b/index.html";
const sidecar = () => JSON.parse(readFileSync(path.join(root, "bars/b/film/take.json"), "utf8")) as Record<string, unknown>;
const shown = (worstTenth: number, shownFrame?: number): RestampParts => ({
  measure: async (_p, look, moments) => moments.map((t) => ({ look, t, wantedFrame: Math.round(t * 30), shownFrame: shownFrame ?? Math.round(t * 30), worstTenth, offset: [0, 0, 0] })),
  warm: vi.fn(async () => [0, 2]),
});

beforeEach(() => {
  root = mkdtempSync(path.join(os.tmpdir(), "restamp-"));
  mkdirSync(path.join(root, "bars/b/film"), { recursive: true });
  mkdirSync(path.join(root, "node_modules/three"), { recursive: true });
  writeFileSync(path.join(root, "node_modules/three/package.json"), '{"version":"0.170.0"}');
  writeFileSync(path.join(root, PAGE), "<p>new code</p>");
  for (const c of ["av1", "h264"]) writeFileSync(path.join(root, `bars/b/film/take.${c}.mp4`), "v");
  writeFileSync(path.join(root, "bars/b/film/take.json"), JSON.stringify({ take: 4, fps: 30, size: { w: 2, h: 2 }, look: "take", commit: "c0", code: "old", warm: [0] }));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("stage-kit film --restamp", () => {
  it("looks once a second over the whole take", () => {
    expect(restampMoments(4)).toEqual([0.5, 1.5, 2.5, 3.5]);
    expect(restampMoments(46)).toHaveLength(46);
  });
  it("a picture that held gets the new checksum and warm list; the commit it was recorded at stays", async () => {
    const r = await filmRestamp({ root, page: PAGE }, shown(3));
    expect(r).toMatchObject({ ok: true, fresh: false, moments: 4 });
    expect(sidecar()).toMatchObject({ code: filmCodeOf(root, "b"), warm: [0, 2], commit: "c0" });
    expect(await filmRestamp({ root, page: PAGE }, shown(3)), "a second run").toMatchObject({ fresh: true });
  });
  it("a picture that moved, or a video frame that never showed, writes nothing", async () => {
    for (const p of [shown(60), shown(3, -1)]) {
      const r = await filmRestamp({ root, page: PAGE }, p);
      expect(r.ok).toBe(false);
      expect(r.failures.length).toBeGreaterThan(0);
      expect(sidecar()).toMatchObject({ code: "old", warm: [0] });
      expect(p.warm).not.toHaveBeenCalled();
    }
  });
  it("without the videos it says so", async () => {
    rmSync(path.join(root, "bars/b/film/take.av1.mp4"));
    await expect(filmRestamp({ root, page: PAGE }, shown(3))).rejects.toThrow(/not on this machine/);
  });
  it("code that changed during the comparison is not stamped", async () => {
    const p = shown(3);
    p.warm = async () => (writeFileSync(path.join(root, PAGE), "<p>edited</p>"), [0]);
    await expect(filmRestamp({ root, page: PAGE }, p)).rejects.toThrow(/changed while/);
    expect(sidecar()).toMatchObject({ code: "old" });
  });
});
