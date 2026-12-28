import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { filmCode, filmFiles } from "../../src/film/code.ts";
import { isFresh, type FilmSidecar } from "../../src/film/sidecar.ts";

const enc = (s: string): Uint8Array => new TextEncoder().encode(s);
const A = { path: "bars/x/page.ts", bytes: enc("page") };
const B = { path: "src/finish/grain.ts", bytes: enc("grain") };

const temps: string[] = [];
afterEach(() => {
  for (const d of temps.splice(0)) rmSync(d, { recursive: true, force: true });
});

/** A small checkout: one bar with a scene file and a film folder, and stage-kit's finish and hand-off files. */
function fixture(): string {
  const root = mkdtempSync(path.join(os.tmpdir(), "film-code-"));
  temps.push(root);
  const put = (p: string, text: string): void => {
    mkdirSync(path.dirname(path.join(root, p)), { recursive: true });
    writeFileSync(path.join(root, p), text);
  };
  put("bars/b/page.ts", "page");
  put("bars/b/index.html", "<div></div>");
  put("bars/b/take.cues.json", "{}");
  put("bars/b/scene/a.ts", "scene");
  put("bars/b/film/code.json", "{}");
  put("src/finish/grain.ts", "grain");
  put("src/stage/handoff.ts", "handoff");
  return root;
}

function codeOf(root: string): string {
  return filmCode(filmFiles(root, "b").map((p) => ({ path: p, bytes: readFileSync(path.join(root, p)) })), "0.170.0");
}

describe("filmCode", () => {
  it("is the same for the same files in any order", () => {
    expect(filmCode([A, B], "0.170.0")).toBe(filmCode([B, A], "0.170.0"));
    expect(filmCode([A, B], "0.170.0")).toMatch(/^[0-9a-f]{64}$/);
  });

  it("changes when one byte of a covered file changes", () => {
    const edited = { path: B.path, bytes: enc("grainX") };
    expect(filmCode([A, edited], "0.170.0")).not.toBe(filmCode([A, B], "0.170.0"));
  });

  it("changes when the three.js version changes", () => {
    expect(filmCode([A, B], "0.171.0")).not.toBe(filmCode([A, B], "0.170.0"));
  });
});

describe("filmFiles", () => {
  it("covers the bar's cues, its page and HTML, the finishing pass, the lens, the hand-off and the quad they draw with, and leaves out the film folder", () => {
    const files = filmFiles(process.cwd(), "02-letter");
    expect(files).toContain("bars/02-letter/take.cues.json");
    expect(files).toContain("bars/02-letter/page.ts");
    expect(files).toContain("bars/02-letter/index.html");
    expect(files).toContain("src/finish/grain.ts");
    expect(files).toContain("src/lens/shaders.ts");
    expect(files).toContain("src/stage/handoff.ts");
    expect(files).toContain("src/stage/composite.ts");
    expect(files.some((f) => f.startsWith("bars/02-letter/film/"))).toBe(false);
  });

  it("gives a new code when a finish file is edited, and the same code when only the film folder changes", () => {
    const root = fixture();
    const before = codeOf(root);
    writeFileSync(path.join(root, "bars/b/film/code.json"), '{"code":"x"}');
    expect(codeOf(root)).toBe(before);
    writeFileSync(path.join(root, "src/finish/grain.ts"), "grain edited");
    expect(codeOf(root)).not.toBe(before);
  });

  it("gives a new code when the bar's index.html is edited (the view's box and its CSS)", () => {
    const root = fixture();
    const before = codeOf(root);
    writeFileSync(path.join(root, "bars/b/index.html"), '<div style="aspect-ratio: 4 / 3"></div>');
    expect(codeOf(root)).not.toBe(before);
  });

  it("ignores local junk (.DS_Store, __pycache__, Blender backups, temp files) and counts a real new file", () => {
    const root = fixture();
    const before = codeOf(root);
    const put = (p: string, text: string): void => {
      mkdirSync(path.dirname(path.join(root, p)), { recursive: true });
      writeFileSync(path.join(root, p), text);
    };
    put("bars/b/scene/.DS_Store", "junk");
    put("bars/b/models/.DS_Store", "junk");
    put("bars/b/models/__pycache__/x.pyc", "junk");
    put("bars/b/models/a.blend1", "junk");
    put("bars/b/models/a.blend12", "junk");
    put("bars/b/models/a.pyo", "junk");
    put("bars/b/scene/a.ts.tmp", "junk");
    put("bars/b/scene/a.ts~", "junk");
    put("src/finish/.hidden/x.ts", "junk");
    expect(codeOf(root)).toBe(before);
    put("bars/b/models/a.glb", "real");
    expect(codeOf(root)).not.toBe(before);
  });

  it("ignores generated out/ folders at any depth, keeps a file named out, and counts a real model", () => {
    const root = fixture();
    const before = codeOf(root);
    const put = (p: string, text: string): void => {
      mkdirSync(path.dirname(path.join(root, p)), { recursive: true });
      writeFileSync(path.join(root, p), text);
    };
    put("bars/b/models/lane/out/bake.json", "{}");
    put("bars/b/models/coast/out/x.glb", "baked");
    put("bars/b/models/lane/out/deeper/y.glb", "baked");
    expect(codeOf(root)).toBe(before);
    put("bars/b/models/lane/out2/z.glb", "source");
    const afterOut2 = codeOf(root);
    expect(afterOut2).not.toBe(before);
    put("bars/b/models/lane/x.glb", "real");
    expect(codeOf(root)).not.toBe(afterOut2);
    const withFile = codeOf(root);
    put("bars/b/models/coast/sub/out", "a file, not a folder");
    expect(codeOf(root)).not.toBe(withFile);
  });
});

describe("isFresh", () => {
  const side: FilmSidecar = { take: 1, fps: 24, size: { w: 960, h: 540 }, look: "night", commit: "abc1234", code: "aaa", warm: [] };
  it("is true on the same code and false on a mismatched one", () => {
    expect(isFresh(side, "aaa")).toBe(true);
    expect(isFresh(side, "bbb")).toBe(false);
  });
});
