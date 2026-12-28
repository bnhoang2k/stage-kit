// The files a film's checksum covers. A film is stale when one of them changes, so the list must hold every file that can change its picture (a miss
// plays an old film, then jumps to a live take that moves in another way) and none that cannot (a note must not make a film stale).
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { filmFiles } from "../../src/film/code.ts";

const ROOT = path.resolve(import.meta.dirname, "../..");
const BAR = "bars/02-letter";

/** What a file takes from others as values, not types: `[names, path]` of each `import` and `export … from`. A name list is empty for `import x` or `*`. */
function valueImports(file: string): [string[], string][] {
  const text = readFileSync(path.join(ROOT, file), "utf8");
  return [...text.matchAll(/^(?:import|export)\s+(?!type\b)([^;"']*?)\s*from\s+["']([^"']+)["']/gm)].map(([, what, from]) => {
    const list = /\{([\s\S]*)\}/.exec(what!)?.[1] ?? "";
    const names = list.split(",").map((n) => n.trim()).filter((n) => n && !n.startsWith("type ")).map((n) => n.split(/\s+as\s+/)[0]!);
    return [names, from!];
  });
}
/** A relative import's file, from the repo root. The source says `.js` where the file is `.ts`. */
const fileOf = (from: string, spec: string): string => path.posix.join(path.posix.dirname(from), spec).replace(/\.js$/, ".ts");
/** Each value `src/index.ts` gives out, with its file. */
const exported = new Map(valueImports("src/index.ts").flatMap(([names, spec]) => names.map((n) => [n, fileOf("src/index.ts", spec)] as const)));

/** The files of `src` that `file` runs code of, its imports' own imports too. */
function kitFilesOf(file: string, seen = new Set<string>()): Set<string> {
  for (const [names, spec] of valueImports(file)) {
    if (!spec.startsWith(".")) continue;
    const at = fileOf(file, spec);
    const files = at !== "src/index.ts" ? [at] : names.map((n) => exported.get(n) ?? `src/index.ts has no ${n}`);
    for (const f of files) {
      if (!f.startsWith("src/") || seen.has(f)) continue;
      seen.add(f);
      if (!f.includes(" ")) kitFilesOf(f, seen);
    }
  }
  return seen;
}

describe("the files a film's checksum covers", () => {
  it("hold every file of the kit that bar 02's scene runs code of", () => {
    const scene = readdirSync(path.join(ROOT, BAR, "scene")).map((f) => `${BAR}/scene/${f}`);
    const kit = new Set(scene.flatMap((f) => [...kitFilesOf(f)]));
    // The reader of imports works: the scene has its lens and its cameras from the kit.
    expect([...kit]).toEqual(expect.arrayContaining(["src/lens/lens.ts", "src/lens/shaders.ts", "src/shots/shots.ts", "src/stage/composite.ts"]));
    const covered = new Set(filmFiles(ROOT, "02-letter"));
    expect([...kit].filter((f) => !covered.has(f))).toEqual([]);
  });

  it("hold the bar's page, sheet, scene, models and pictures, and no note, script, test, card or film", () => {
    const files = filmFiles(ROOT, "02-letter");
    for (const f of ["index.html", "page.ts", "take.cues.json", "scene/take.ts", "models/study.glb", "models/lane/bake/lane.glb", "props/plate.webp", "surfaces/letter_written_color.png"]) expect(files).toContain(`${BAR}/${f}`);
    expect(files.filter((f) => /\.(md|py|test\.ts)$|\/bar\.json$|\/film\/|\/sheets\/|\/renders\//.test(f))).toEqual([]);
  });
});

const temps: string[] = [];
afterEach(() => {
  for (const d of temps.splice(0)) rmSync(d, { recursive: true, force: true });
});

describe("a bar with other names", () => {
  it("is covered too: its sheet, its own code folder and its pictures, whatever it calls them", () => {
    const root = mkdtempSync(path.join(os.tmpdir(), "film-files-"));
    temps.push(root);
    const put = (p: string): void => {
      mkdirSync(path.dirname(path.join(root, p)), { recursive: true });
      writeFileSync(path.join(root, p), "x");
    };
    const yes = ["bars/rain/index.html", "bars/rain/rain.cues.json", "bars/rain/lib/drops.ts", "bars/rain/sky.webp", "bars/rain/surfaces/sheets/paper.png"];
    const no = ["bars/rain/bar.json", "bars/rain/notes.md", "bars/rain/gate.test.ts", "bars/rain/film/take.json", "bars/rain/lib/make_sky.py", "bars/rain/models/cloud/sheets/front.png", "bars/rain/models/renders/cloud.jpg", "bars/rain/out/sky.exr"];
    for (const p of [...yes, ...no]) put(p);
    expect(filmFiles(root, "rain")).toEqual(yes.sort());
  });
});
