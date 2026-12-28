import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createProbeServer } from "../../src/probe/server.ts";

let dir: string;
beforeAll(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), "probe-server-"));
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const start = (walk: string) => createProbeServer({ root: dir, port: 0, host: "127.0.0.1", outDir: path.join(dir, "out"), walk });

describe("the probe server's --walk", () => {
  it("refuses a folder before it serves", async () => {
    mkdirSync(path.join(dir, "folder"));
    await expect(start(path.join(dir, "folder")).then((s) => s.close())).rejects.toThrow(/--walk .*folder is not a file/);
  });

  it("answers 404, and goes on serving, when the file has become a folder", async () => {
    const walk = path.join(dir, "walk.js");
    writeFileSync(walk, "// walk\n");
    const s = await start(walk);
    try {
      expect((await fetch(`${s.url}/__stage-kit/walk.js`)).status).toBe(200);
      rmSync(walk);
      mkdirSync(walk);
      expect((await fetch(`${s.url}/__stage-kit/walk.js`)).status).toBe(404);
    } finally {
      await s.close();
    }
  });
});
