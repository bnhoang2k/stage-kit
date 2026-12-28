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

/** A folder named `out` holds generated build output (the model-kit bakes in each model folder's `out` folder), not source. It is gitignored and differs with each machine's bake state, so it is skipped at any depth. What a page loads is copied out of it, and that copy is covered. A file named `out` is not skipped. */
export function isGeneratedDir(name: string): boolean {
  return name === "out";
}

/** A file no page loads, so an edit to it cannot change the picture: a note, a Python script that makes a model or a picture (what it makes is covered), a test, the bar's own card (`bar.json`). */
export function isNoPicture(name: string): boolean {
  return /\.(md|py)$/.test(name) || /\.test\.tsx?$/.test(name) || name === "bar.json";
}

/** A folder no page loads: pictures of a model for a person to look at, beside the model (`models/lane/sheets`). `rel`: the folder's path. Elsewhere a folder of these names may hold what a scene draws with. */
export function isNoPictureDir(rel: string): boolean {
  return /\/models\/(.+\/)?(sheets|renders)$/.test(rel);
}

/** Every file under `rel` (a file or a folder) as paths relative to `root`, with `/` separators. A missing path gives none; what cannot change a picture is skipped. */
function walk(root: string, rel: string): string[] {
  const abs = path.join(root, rel);
  if (!existsSync(abs)) return [];
  if (!statSync(abs).isDirectory()) return [rel];
  const out: string[] = [];
  for (const name of readdirSync(abs).sort()) {
    if (isLocalJunk(name)) continue;
    const dir = statSync(path.join(abs, name)).isDirectory();
    if (dir ? isGeneratedDir(name) || isNoPictureDir(`${rel}/${name}`) : isNoPicture(name)) continue;
    out.push(...walk(root, `${rel}/${name}`));
  }
  return out;
}

/**
 * The part of the kit that decides what a scene draws: the finishing pass, the lens, the cameras, the hand-off and the quad they draw with. A scene's
 * imports from the kit must be in here (`test/unit/film-files.test.ts` follows them). The stage itself is left out: it decides when a scene draws
 * and at what size, not what, and most edits to it change no picture. After one that does, record the film again.
 */
const KIT = ["src/finish", "src/lens", "src/shots", "src/stage/handoff.ts", "src/stage/composite.ts"];

/**
 * The files that decide how a bar's take looks, as sorted paths relative to `root`: everything in the bar's folder a page can load, whatever a bar
 * calls it (its page and HTML, cue sheets, scene code, models, pictures), and `KIT`. Its `film/` folder and what no page loads are left out
 * (`isNoPicture`, `isNoPictureDir`).
 * Not covered: the model-kit bakes under each model's `out/` folder (`isGeneratedDir`). A bake from a newer model-kit changes the picture without
 * changing this code, so re-record the film after a re-bake.
 */
export function filmFiles(root: string, bar: string): string[] {
  const film = `bars/${bar}/film/`;
  return [`bars/${bar}`, ...KIT].flatMap((rel) => walk(root, rel)).filter((f) => !f.startsWith(film)).sort();
}

/** The checksum of one bar's take code in the checkout at `root`. */
export function filmCodeOf(root: string, bar: string): string {
  const three = (JSON.parse(readFileSync(path.join(root, "node_modules/three/package.json"), "utf8")) as { version: string }).version;
  return filmCode(
    filmFiles(root, bar).map((p) => ({ path: p, bytes: readFileSync(path.join(root, p)) })),
    three,
  );
}
