import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

/** The hex SHA-256 over the three.js version and every file's path and bytes, in path order. The same files give the same code in any order. */
export function filmCode(files: { path: string; bytes: Uint8Array }[], threeVersion: string): string {
  const h = createHash("sha256");
  h.update(`three ${threeVersion}\n`);
  const sorted = [...files].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  for (const f of sorted) {
    // The path and the byte length are fixed in front of the bytes, so two files cannot swap content and give the same code.
    h.update(`${f.path}\0${f.bytes.length}\0`);
    h.update(f.bytes);
  }
  return h.digest("hex");
}

/** Local leftovers that are not take code and differ from machine to machine: dot-files and dot-folders (`.DS_Store`), Python caches, Blender backups (`a.blend1`) and editor temp files. Skipped by name, so the code needs no git. */
export function isLocalJunk(name: string): boolean {
  return name.startsWith(".") || name === "__pycache__" || /\.(pyc|pyo|tmp)$/.test(name) || /\.blend\d+$/.test(name) || name.endsWith("~");
}

/** A folder named `out` holds generated build output (the model-kit bakes in each model folder's `out` folder), not source. It is gitignored and differs with each machine's bake state, so it is skipped at any depth. The bake scripts, `.blend` files and models that produce it stay covered. A file named `out` is not skipped. */
export function isGeneratedDir(name: string): boolean {
  return name === "out";
}

/** Every file under `rel` (a file or a folder) as paths relative to `root`, with `/` separators. A missing path gives none; local junk and generated `out/` folders are skipped. */
function walk(root: string, rel: string): string[] {
  const abs = path.join(root, rel);
  if (!existsSync(abs)) return [];
  if (!statSync(abs).isDirectory()) return [rel];
  const out: string[] = [];
  for (const name of readdirSync(abs).sort()) {
    if (isLocalJunk(name)) continue;
    if (isGeneratedDir(name) && statSync(path.join(abs, name)).isDirectory()) continue;
    out.push(...walk(root, `${rel}/${name}`));
  }
  return out;
}

/**
 * The files that decide how a bar's take looks, as sorted paths relative to `root`: the bar's scene, models, props, surfaces, cue sheet, page and its
 * HTML (`index.html`: the view's box and its CSS), plus stage-kit's finishing pass and hand-off. The bar's `film/` folder is left out.
 * Not covered: the model-kit bakes under each model's `out/` folder (`isGeneratedDir`). A bake from a newer model-kit changes the picture without
 * changing this code, so re-record the film after a re-bake.
 */
export function filmFiles(root: string, bar: string): string[] {
  const b = `bars/${bar}`;
  const covered = [`${b}/scene`, `${b}/models`, `${b}/props`, `${b}/surfaces`, `${b}/take.cues.json`, `${b}/page.ts`, `${b}/index.html`, "src/finish", "src/stage/handoff.ts"];
  return covered.flatMap((rel) => walk(root, rel)).sort();
}

/** The checksum of one bar's take code in the checkout at `root`. */
export function filmCodeOf(root: string, bar: string): string {
  const three = (JSON.parse(readFileSync(path.join(root, "node_modules/three/package.json"), "utf8")) as { version: string }).version;
  return filmCode(
    filmFiles(root, bar).map((p) => ({ path: p, bytes: readFileSync(path.join(root, p)) })),
    three,
  );
}
