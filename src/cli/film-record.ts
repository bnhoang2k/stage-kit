import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { openPage } from "../checks/harness.js";
import type { PageHandle } from "../checks/harness.js";
import { serve } from "../checks/serve.js";
import { filmCodeOf } from "../film/code.js";
import { FILM_EL, FILM_FPS, FILM_SCALE, FILM_TAKE, FILM_WINDOW, NO_FILM_BOX, frameMs, recordsAt, wrongRate } from "../film/recording.js";
import type { FilmSidecar } from "../film/sidecar.js";

export { FILM_FPS, frameMs };

export type Codec = "av1" | "h264";

/** Saved beside the frames: frames of another window or scale are not resumed. */
const SHAPE = `${FILM_WINDOW.width}x${FILM_WINDOW.height}@${FILM_SCALE.toFixed(6)}`;
/** How often (in frames) the sample file is saved while recording. */
const SAVE_EVERY = 50;
/** How long the page may take to build its view. */
const LOAD_MS = 60_000;
const CODECS: Codec[] = ["av1", "h264"];

/** The seconds at which the program count first rises above what it was before (`baseline`, the count taken before the first frame is drawn; none is 0). */
export function warmList(series: { t: number; programs: number }[], baseline = 0): number[] {
  const out: number[] = [];
  let seen = baseline;
  for (const s of series) {
    if (s.programs > seen) out.push(s.t);
    seen = Math.max(seen, s.programs);
  }
  return out;
}

/** The frame a rerun starts at: the first one with no file. */
export function resumeFrame(have: Set<number>): number {
  let k = 0;
  while (have.has(k)) k++;
  return k;
}

/**
 * The video filter chain: crop to even sides (yuv420p needs them), then turn the sRGB pictures into BT.709 limited-range YUV explicitly. Without the
 * `scale` step ffmpeg uses its default BT.601 matrix and leaves the video untagged, and browsers decode untagged HD video as BT.709, so hues would shift.
 * `format` after `scale` makes this `scale` do the conversion, not a later automatic one.
 */
export const FILM_VF = "crop=trunc(iw/2)*2:trunc(ih/2)*2,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p";

/** The longest time between two keyframes of a film, seconds (`encodeArgs`). */
export const KEYFRAME_S = 1;

/**
 * The ffmpeg arguments that follow the input, ending with `out`. Even sides come from the caller's `-vf`. AV1 uses SVT-AV1 at preset 8 and H.264 uses
 * x264 slow. Measured on bar 02's 46 s take at 1920 x 1200: AV1 crf 42 is 8.5 MB, H.264 crf 30 is 10.3 MB (crf 34 and 26 gave 16.7 and 18.5 MB, too close to the 20 MB cap for a look with more grain or detail).
 * A keyframe at least every second (`KEYFRAME_S`): the hand-back seeks the video to where live stood, and a seek decodes from the keyframe before it.
 * With the encoders' own default the keyframes stood 5.4 s (AV1) and up to 8 s (H.264) apart. SVT-AV1 takes `-g` as its gop size (its log says
 * "gop size 30"). On bar 02's take, 1 s grew the AV1 file by 5% (8.4 to 8.9 MB) and the H.264 file by 10% (10.4 to 11.4 MB).
 */
export function encodeArgs(codec: Codec, fps: number, out: string): string[] {
  // The tags go in the container (`-color*`) and, for each encoder, in its bitstream too.
  const video =
    codec === "av1"
      ? ["-c:v", "libsvtav1", "-preset", "8", "-crf", "42", "-svtav1-params", "color-primaries=1:transfer-characteristics=1:matrix-coefficients=1:color-range=0"]
      : ["-c:v", "libx264", "-preset", "slow", "-crf", "30", "-x264-params", "colorprim=bt709:transfer=bt709:colormatrix=bt709:range=tv"];
  const gop = String(Math.max(1, Math.round(fps * KEYFRAME_S)));
  return [...video, "-g", gop, "-r", String(fps), "-pix_fmt", "yuv420p", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv", "-movflags", "+faststart", out];
}

export type FilmOpts = {
  /** The folder the page is served from, and the repo root the bar is in. */
  root: string;
  /** The page, a path inside `root`: `bars/<bar>/index.html`. */
  page: string;
  /** `take` or none is the page as it is; another name is `&look=<name>`. */
  look?: string;
  fps?: number;
  /** The take's length in seconds. */
  take?: number;
  /** Where the PNG frames and `programs.json` go. Default: a folder in the machine's temp folder, keyed by bar and look. */
  framesDir?: string;
  /** Stop recording frames cleanly after this many seconds; a rerun resumes. */
  budgetS?: number;
  /** Run the warm pass alone: play the whole take once without pictures and save when the renderer's program count rises. */
  warm?: boolean;
  /** Encode this one codec (all frames and the warm pass must exist). */
  encode?: Codec;
  /** Keep the frames at the end of an all-in-one run; without it they are deleted. */
  keepFrames?: boolean;
};

/** What is saved beside the frames (`meta.json`), so a rerun resumes only frames of the same code, look, length and window. */
type Saved = {
  code: string;
  look: string;
  fps: number;
  take: number;
  /** `SHAPE` when the frames were recorded. */
  shape: string;
  /** The codecs already encoded from these frames, and the `film/` folder their videos are in: the default frames dir serves every checkout of the machine. */
  encoded?: Codec[];
  into?: string;
};

/** The warm pass's result (`warm.json` in the frames dir): the seconds at which the program count rose, over one continuous run from frame 0. */
type Warmed = Saved & { baseline: number; warm: number[] };

export type FilmResult = { frames: number; total: number; encoded: Codec[]; sidecar: string | null; framesDir: string };

const frameName = (k: number): string => String(k).padStart(5, "0") + ".png";

/** The bar a page belongs to, its folder, and the page's path inside `root`. */
export function barOf(root: string, page: string): { bar: string; dir: string; rel: string } {
  if (page.includes("?")) throw new Error(`film: ${page} has a query, which the recorder would drop; name a look with --look`);
  const rel = path.relative(path.resolve(root), path.resolve(root, page)).split(path.sep).join("/");
  const m = /^bars\/([^/]+)\/[^/]+\.html$/.exec(rel);
  if (!m) throw new Error(`film: ${page} is not a page of a bar (bars/<bar>/<page>.html)`);
  return { bar: m[1] as string, dir: path.resolve(root, "bars", m[1] as string), rel };
}

/** A PNG's pixel size, from its header. */
function pngSize(bytes: Buffer): { w: number; h: number } {
  return { w: bytes.readUInt32BE(16), h: bytes.readUInt32BE(20) };
}

const even = (n: number): number => n - (n % 2);

function readJson<T>(file: string): T | null {
  try {
    return JSON.parse(readFileSync(file, "utf8")) as T;
  } catch {
    return null;
  }
}

function writeJson(file: string, value: unknown): void {
  writeFileSync(file + ".part", JSON.stringify(value) + "\n");
  renameSync(file + ".part", file);
}

const sameRun = (a: Saved, b: Saved): boolean => a.code === b.code && a.look === b.look && a.fps === b.fps && a.take === b.take && a.shape === b.shape;

function framesPresent(dir: string): Set<number> {
  const have = new Set<number>();
  for (const f of readdirSync(dir)) {
    const m = /^(\d{5})\.png$/.exec(f);
    if (m) have.add(Number(m[1]));
  }
  return have;
}

function log(msg: string): void {
  console.log(`film: ${msg}`);
}

/**
 * Records a bar's take from the page's own seek (`?seek&stage-test&headless`), frame by frame, and encodes it. It runs in stages that a rerun carries on from,
 * because a full take is ~1,380 frames of 1920 x 1200:
 * 1. Frames. Each is `stepTo(frameMs(k, fps))` (forward from the last frame, so the cost is one frame, not a replay) and a PNG of the view's box, in `framesDir`.
 *    `budgetS` stops after that long; a rerun starts at the first missing frame (a fresh seek to the frame before it, then `stepTo` on).
 * 2. The warm pass (`warm: true`). One fresh page plays the whole take from 0 with no pictures and samples the program count after every frame. It is
 *    separate from the frames, so the warm list is one continuous series and never depends on how the recording was staged.
 * 3. One encode (`encode: "av1" | "h264"`), from the whole directory of frames. The one that completes the pair writes the sidecar (it needs the warm pass).
 * With none of `budgetS`, `warm` and `encode`, it does all of them and then deletes the frames.
 */
export async function filmRecord(opts: FilmOpts): Promise<FilmResult> {
  const fps = opts.fps ?? FILM_FPS;
  const take = opts.take ?? FILM_TAKE;
  if (!(fps > 0) || !(take > 0)) throw new Error(`film: --fps ${fps} and --take ${take} must be above 0`);
  if (!recordsAt(fps)) throw new Error(wrongRate(fps));
  const { bar, dir: barDir, rel } = barOf(opts.root, opts.page);
  const look = opts.look && opts.look !== "take" ? opts.look : "take";
  const total = Math.round(take * fps);
  const filmDir = path.join(barDir, "film");
  const framesDir = path.resolve(opts.framesDir ?? path.join(os.tmpdir(), "stage-kit-film", `${bar}-${look}`));
  const metaFile = path.join(framesDir, "meta.json");
  const warmFile = path.join(framesDir, "warm.json");
  mkdirSync(framesDir, { recursive: true });
  const code = filmCodeOf(path.resolve(opts.root), bar);
  const meta: Saved = { code, look, fps, take, shape: SHAPE };

  // A directory from other code, another look or another length cannot be resumed: start it again.
  const saved = readJson<Saved>(metaFile);
  const leftovers = readdirSync(framesDir).some((f) => /^\d{5}\.png$/.test(f) || f === "warm.json");
  if ((saved && !sameRun(saved, meta)) || (!saved && leftovers)) {
    log(`the frames in ${framesDir} are from other code, look or length: starting again`);
    for (const f of readdirSync(framesDir)) if (/^\d{5}\.png$/.test(f) || f === "warm.json" || f === "programs.json" || f === "meta.json") rmSync(path.join(framesDir, f));
  }
  for (const f of readdirSync(framesDir)) if (f.endsWith(".part")) rmSync(path.join(framesDir, f));
  let start = resumeFrame(framesPresent(framesDir));
  // The codecs encoded from these frames. A run that has a frame to record starts the list again: a video made before it is not of these frames.
  const done = new Set<Codec>(saved && sameRun(saved, meta) && saved.into === filmDir && start >= total ? saved.encoded : []);
  const note = (): void => writeJson(metaFile, { ...meta, encoded: [...done], into: filmDir });
  note();

  const all = opts.budgetS === undefined && opts.encode === undefined && !opts.warm;
  const job = { root: opts.root, rel, look, total, fps, framesDir };
  if (opts.encode === undefined && !opts.warm && start < total) {
    const t0 = Date.now();
    await recordFrames({ ...job, start, ...(opts.budgetS !== undefined && { budgetS: opts.budgetS }) });
    start = resumeFrame(framesPresent(framesDir));
    log(`${start} of ${total} frames in ${framesDir} (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
  }
  if (opts.warm || all) {
    const t0 = Date.now();
    const w = await warmPass(job);
    writeJson(warmFile, { ...meta, ...w } satisfies Warmed);
    log(`warm pass: ${w.warm.length} times from ${total} frames in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  }
  const encoded: Codec[] = [];
  let sidecar: string | null = null;
  const toEncode = opts.encode !== undefined ? [opts.encode] : all ? CODECS : [];
  if (toEncode.length > 0) {
    if (start < total) throw new Error(`film: only ${start} of ${total} frames exist in ${framesDir}; record the rest first`);
    const warmed = readJson<Warmed>(warmFile);
    if (!warmed || !sameRun(warmed, meta)) throw new Error(`film: no warm pass for this code in ${framesDir}; run the same command with --warm first`);
    mkdirSync(filmDir, { recursive: true });
    const video = (codec: Codec): string => path.join(filmDir, `${look}.${codec}.mp4`);
    for (const codec of toEncode) {
      const t0 = Date.now();
      // Written beside the video and renamed over it, so a stopped encode leaves the old one whole.
      const part = path.join(filmDir, `${look}.${codec}.part.mp4`);
      try {
        encodeFrames(codec, fps, framesDir, part);
      } catch (e) {
        rmSync(part, { force: true });
        throw e;
      }
      // One sidecar speaks for both videos. It goes before either changes, and comes back when both are from these frames: until then the page plays live.
      rmSync(path.join(filmDir, `${look}.json`), { force: true });
      renameSync(part, video(codec));
      done.add(codec);
      note();
      encoded.push(codec);
      log(`${look}.${codec}.mp4 encoded in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
      const missing = CODECS.filter((c) => !done.has(c) || !existsSync(video(c)));
      if (missing.length === 0) sidecar = writeSidecar({ root: path.resolve(opts.root), filmDir, framesDir, look, fps, take, code, warm: warmed.warm });
      else log(`${look}.json is written once ${missing.join(" and ")} is encoded from these frames too`);
    }
  }
  if (all && !opts.keepFrames) rmSync(framesDir, { recursive: true, force: true });
  return { frames: start, total, encoded, sidecar, framesDir };
}

type Job = { root: string; rel: string; look: string; total: number; fps: number; framesDir: string };

/** Opens the bar's page for the recorder on the machine's graphics card, waits for its view, and runs `body`. Closes only what it opened. */
async function withFilmPage<T>(j: Job, body: (h: PageHandle, began: number) => Promise<T>): Promise<T> {
  const server = await serve(path.resolve(j.root));
  const began = Date.now();
  const q = ["seek", "stage-test", "headless", ...(j.look !== "take" ? [`look=${encodeURIComponent(j.look)}`] : [])].join("&");
  try {
    const h = await openPage(`${server.url}/${j.rel}?${q}`, { viewport: FILM_WINDOW, deviceScaleFactor: FILM_SCALE, hardwareGl: true });
    try {
      // The stage exists early, but a bar's view only after its models load: a seek before it draws nothing, and frames would be blank.
      await h.page
        .waitForFunction("window.__stage !== undefined && window.__stage.state().views.length > 0 && window.__stage.state().pending.count === 0", undefined, { timeout: LOAD_MS, polling: 100 })
        .catch((e: Error) => {
          throw new Error(`film: the page has no view after ${LOAD_MS / 1000} s, so there is nothing to record. Did its models load (has model-kit baked them)? ${e.message}`);
        });
      const gpu = await h.page.evaluate(() => {
        const g = document.createElement("canvas").getContext("webgl2");
        const e = g?.getExtension("WEBGL_debug_renderer_info");
        return g && e ? String(g.getParameter(e.UNMASKED_RENDERER_WEBGL)) : "unknown";
      });
      if (/swiftshader/i.test(gpu)) log(`warning: the renderer is software (${gpu}); a frame takes ~8 times longer than on a graphics card`);
      log(`renderer ${gpu}`);
      return await body(h, began);
    } finally {
      // The page's browser is its own (`hardwareGl`), closed here; the shared headless browser was never used.
      await h.close();
    }
  } finally {
    await server.close();
  }
}

async function recordFrames(j: Job & { start: number; budgetS?: number }): Promise<void> {
  const deadline = j.budgetS !== undefined ? Date.now() + j.budgetS * 1000 : Infinity;
  await withFilmPage(j, async (h, began) => {
    // A rerun stands on the frame before the first missing one (a fresh seek; its picture is already saved), then steps on.
    await h.stage("seek", j.start === 0 ? 0 : frameMs(j.start - 1, j.fps));
    log(`page ready, standing at frame ${Math.max(0, j.start - 1)} after ${((Date.now() - began) / 1000).toFixed(1)} s`);
    const box = await h.page.evaluate((sel) => {
      const r = document.querySelector(sel)?.getBoundingClientRect();
      return r ? { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) } : null;
    }, FILM_EL);
    if (!box) throw new Error(`film: ${NO_FILM_BOX}`);
    let size: { w: number; h: number } | null = null;
    for (let k = j.start; k < j.total; k++) {
      if (k > 0) await h.stage("stepTo", frameMs(k, j.fps));
      const png = await h.page.screenshot({ type: "png", clip: box, timeout: 100_000 });
      const s = pngSize(png);
      if (size && (s.w !== size.w || s.h !== size.h)) throw new Error(`film: frame ${k} is ${s.w}x${s.h}, the one before it ${size.w}x${size.h}`);
      size = s;
      const file = path.join(j.framesDir, frameName(k));
      writeFileSync(file + ".part", png);
      renameSync(file + ".part", file);
      if ((k + 1) % SAVE_EVERY === 0) log(`frame ${k + 1} of ${j.total} at ${((Date.now() - began) / 1000).toFixed(1)} s`);
      if (Date.now() > deadline) break;
    }
  });
}

/**
 * The warm pass: one fresh page (under `?seek` the stage warms nothing and a scene never warms itself, so every program shows), the program count read before the first seek, then `seek(0)` and `stepTo` through every frame time with no
 * screenshots, reading the count after each frame. `warmList` over that one series is exact: a program shows as a rise only when it is first compiled.
 */
async function warmPass(j: Job): Promise<{ baseline: number; warm: number[] }> {
  return withFilmPage(j, async (h, began) => {
    const programs = (): Promise<number> => h.stage<number>("programs");
    const baseline = await programs();
    const series: { t: number; programs: number }[] = [];
    await h.stage("seek", 0);
    series.push({ t: 0, programs: await programs() });
    for (let k = 1; k < j.total; k++) {
      await h.stage("stepTo", frameMs(k, j.fps));
      series.push({ t: k / j.fps, programs: await programs() });
      if (k % 200 === 0) log(`warm pass: frame ${k} of ${j.total} at ${((Date.now() - began) / 1000).toFixed(1)} s`);
    }
    return { baseline, warm: warmList(series, baseline) };
  });
}

/** The warm list alone, from one warm pass over the page as it is now (`stage-kit film --restamp`). */
export async function warmTimes(o: { root: string; page: string; look: string; fps: number; take: number }): Promise<number[]> {
  const { rel } = barOf(o.root, o.page);
  return (await warmPass({ root: o.root, rel, look: o.look, total: Math.round(o.take * o.fps), fps: o.fps, framesDir: "" })).warm;
}

/** One encode of the whole directory of frames into `out` (see `FILM_VF`). */
function encodeFrames(codec: Codec, fps: number, framesDir: string, out: string): void {
  const args = ["-y", "-loglevel", "error", "-framerate", String(fps), "-start_number", "0", "-i", path.join(framesDir, "%05d.png"), "-vf", FILM_VF, ...encodeArgs(codec, fps, out)];
  const run = spawnSync("ffmpeg", args, { stdio: "inherit" });
  if (run.error || run.status !== 0) throw new Error(`film: ffmpeg ${codec} failed${run.error ? ` (${run.error.message}; is ffmpeg on the PATH?)` : ` with status ${run.status}`}`);
}

function writeSidecar(a: { root: string; filmDir: string; framesDir: string; look: string; fps: number; take: number; code: string; warm: number[] }): string {
  const first = readFileSync(path.join(a.framesDir, frameName(0)));
  const s = pngSize(first);
  const commit = spawnSync("git", ["rev-parse", "HEAD"], { cwd: a.root, encoding: "utf8" });
  if (commit.status !== 0) throw new Error("film: git rev-parse HEAD failed, so the sidecar has no commit");
  const side: FilmSidecar = {
    take: a.take,
    fps: a.fps,
    size: { w: even(s.w), h: even(s.h) },
    look: a.look,
    commit: commit.stdout.trim(),
    code: a.code,
    warm: a.warm,
  };
  const file = path.join(a.filmDir, `${a.look}.json`);
  writeJson(file, side);
  return file;
}
