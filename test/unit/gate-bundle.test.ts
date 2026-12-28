import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { SourceMapPayload } from "node:module";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadBuild, restoreMarkers } from "../pages/fixtures/gate-bundle.ts";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));

/** Three clock reads the bundler moves or strips comments from, and one with no marker. */
const SOURCE = `export const wall = () => performance.now(); // motion-kit:clock
export const stamp = (name) => ({
  name,
  at: new Date().toISOString(), // motion-kit:not-motion
});
export const bare = () => performance.now();
export const joined = () => ({
  first: Date.now(), // motion-kit:not-motion
});
export const pair = () => [
  Date.now(), // motion-kit:not-motion
  Date.now(),
];
`;

describe("the gate bundle's markers", () => {
  let dir: string;
  let lines: string[];
  beforeAll(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), "stage-kit-markers-"));
    const entry = path.join(dir, "entry.js");
    await writeFile(entry, SOURCE);
    const build = await loadBuild(ROOT);
    const built = (await build({
      configFile: false,
      logLevel: "silent",
      root: dir,
      build: { write: false, minify: false, sourcemap: "hidden", lib: { entry, formats: ["iife"], name: "X", fileName: () => "x.js" } },
    })) as { output: { code: string; map: SourceMapPayload }[] }[];
    const chunk = built[0]!.output[0]!;
    lines = restoreMarkers(chunk.code, chunk.map).split("\n");
  });
  afterAll(() => rm(dir, { recursive: true, force: true }));
  const line = (text: string): string => lines.find((l) => l.includes(text)) ?? "";

  it("puts a marker back on the line of the code it was written on", () => {
    expect(line("wall = ")).toMatch(/performance\.now\(\); \/\/ motion-kit:clock$/);
    expect(line("toISOString")).toMatch(/\/\/ motion-kit:not-motion$/);
  });

  it("leaves an unmarked read unmarked", () => {
    expect(line("bare = ")).toMatch(/performance\.now\(\);$/);
  });

  it("gives no marker to a line that joins marked code to unmarked code", () => {
    expect(line("joined = "), "the bundler puts the object on one line").toContain("Date.now()");
    expect(line("joined = ")).not.toContain("motion-kit:");
    expect(line("pair = "), "the bundler puts the array on one line").toContain("Date.now(), Date.now()");
    expect(line("pair = ")).not.toContain("motion-kit:");
  });
});
