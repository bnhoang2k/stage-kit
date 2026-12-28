// The film of the film tests: 8 s of fixtures/film.ts, recorded by `stage-kit film` (its own page, warm pass and encoders). A recording takes a minute or
// more with no graphics card, so it is kept in the machine's temp folder, under the checksum of all it comes from: a new worktree, a second test file and
// the next run find it there.
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { afterAll, beforeAll } from "vitest";
import { closeBrowser } from "../../src/checks/harness.ts";
import { serve } from "../../src/checks/serve.ts";
import { filmCodeOf } from "../../src/film/code.ts";
import { ROOT } from "./rig.ts";

const run = promisify(execFile);
const CLI = path.join(ROOT, "dist/src/cli/stage-kit.js");
const KEPT = path.join(os.tmpdir(), "stage-kit-film-fixture");

/** Long enough that a busy machine (the page's software drawing is slow) still warms and goes live before the film ends. */
export const TAKE = 8;
/** How long one recording may take. */
const RECORD_LIMIT_MS = 280_000;
/** How long the set-up of a film test may take: a recording, or the wait for another run's. */
const FILM_SETUP_MS = 300_000;

type Sidecar = { take: number; warm: number[]; code: string };
/** `dir`: a repo of its own for the fixture, to serve. `bars/film/index.html` in it is the film's page. */
type FilmRepo = { dir: string; side: Sidecar; remove(): void };

type Film = {
  /** The page's address, and its file. */
  url: string;
  page: string;
  side: Sidecar;
  /** While a gate is set, requests for the video wait for it (the stall tests). */
  videoGate: Promise<void> | null;
};

/** The checksum of what a recording comes from: the page and the take code (`filmCodeOf`), the whole kit, whose recorder, server and stage make it, and the length. */
function keyOf(dir: string): string {
  const h = createHash("sha256").update(`${filmCodeOf(dir, "film")}\n${TAKE}\n`);
  for (const f of readdirSync(path.join(ROOT, "src"), { recursive: true, encoding: "utf8" }).sort()) if (statSync(path.join(ROOT, "src", f)).isFile()) h.update(`${f}\n`).update(readFileSync(path.join(ROOT, "src", f)));
  return h.digest("hex").slice(0, 32);
}

/** Whether a lock was left by a run that was stopped: the process it names is gone, or it is older than a recording may take. */
function leftBehind(lock: string): boolean {
  const since = statSync(lock, { throwIfNoEntry: false })?.mtimeMs;
  if (since === undefined) return false; // Given back a moment ago.
  if (Date.now() - since > RECORD_LIMIT_MS) return true;
  try {
    const pid = Number(readFileSync(lock, "utf8"));
    if (pid > 0) process.kill(pid, 0); // Signal 0 sends nothing: it asks whether the process is there.
    return false;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "ESRCH";
  }
}

/**
 * The folder that holds the recording for the repo in `dir`, recorded now when there is none. Two runs may ask at once: the first takes the lock, a file
 * with its process's number, and the other waits. A recording is put in place whole, by a rename, so no run ever reads half of one, not even when a lock
 * was taken over.
 */
async function recording(dir: string): Promise<string> {
  const kept = path.join(KEPT, keyOf(dir));
  const lock = `${kept}.lock`;
  mkdirSync(KEPT, { recursive: true });
  while (!existsSync(kept)) {
    try {
      writeFileSync(lock, String(process.pid), { flag: "wx" });
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
      if (leftBehind(lock)) rmSync(lock, { force: true });
      else await new Promise((r) => setTimeout(r, 200));
      continue;
    }
    const work = mkdtempSync(path.join(KEPT, "work-"));
    try {
      // The frames go in a folder of this run's own: the recorder's default one is shared by every checkout on the machine.
      await run("node", [CLI, "film", "bars/film/index.html", "--take", String(TAKE), "--frames-dir", path.join(work, "frames")], { cwd: dir, timeout: RECORD_LIMIT_MS, maxBuffer: 1 << 26 });
      cpSync(path.join(dir, "bars/film/film"), path.join(work, "film"), { recursive: true });
      try {
        renameSync(path.join(work, "film"), kept);
      } catch (e) {
        // Another run took over the lock and was first: its recording is of the same page, so it serves.
        if (!existsSync(kept)) throw e;
      }
    } finally {
      rmSync(work, { recursive: true, force: true });
      rmSync(lock, { force: true });
    }
  }
  return kept;
}

/** Makes the fixture's repo: links to this repo's `dist`, `src` and `node_modules`, the fixture as the page of a bar named "film", and its recorded film. */
async function filmRepo(): Promise<FilmRepo> {
  mkdirSync(path.join(ROOT, "test-results"), { recursive: true });
  const dir = mkdtempSync(path.join(ROOT, "test-results/film-"));
  const remove = (): void => rmSync(dir, { recursive: true, force: true });
  try {
    const bar = path.join(dir, "bars/film");
    mkdirSync(bar, { recursive: true });
    for (const name of ["dist", "node_modules", "src"]) symlinkSync(path.join(ROOT, name), path.join(dir, name));
    // The page and its source (the source stands for the bar's page.ts in the take code).
    copyFileSync(path.join(ROOT, "test/pages/fixtures/film.html"), path.join(bar, "index.html"));
    copyFileSync(path.join(ROOT, "test/pages/fixtures/film.ts"), path.join(bar, "page.ts"));
    cpSync(await recording(dir), path.join(bar, "film"), { recursive: true });
    await run("node", [CLI, "film-hash", "film"], { cwd: dir });
    return { dir, side: JSON.parse(readFileSync(path.join(bar, "film/take.json"), "utf8")) as Sidecar, remove };
  } catch (e) {
    remove();
    throw e;
  }
}

/** The film's page while a test file runs: call it at the top of the file. */
export function serveFilm(): Film {
  const film: Film = { url: "", page: "", side: { take: 0, warm: [], code: "" }, videoGate: null };
  let repo: FilmRepo | undefined;
  let server: Awaited<ReturnType<typeof serve>> | undefined;
  beforeAll(async () => {
    repo = await filmRepo();
    server = await serve(repo.dir, 0, {
      intercept: async (req) => {
        if (film.videoGate && /\.mp4$/.test(req.url ?? "")) await film.videoGate;
        return false;
      },
    });
    Object.assign(film, { url: `${server.url}/bars/film/index.html`, page: path.join(repo.dir, "bars/film/index.html"), side: repo.side });
  }, FILM_SETUP_MS);
  afterAll(async () => {
    await closeBrowser();
    await server?.close();
    repo?.remove();
  });
  return film;
}
