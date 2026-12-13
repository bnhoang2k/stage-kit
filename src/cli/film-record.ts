import { spawnSync } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { openPage } from "../checks/harness.js";
import type { PageHandle } from "../checks/harness.js";
import { serve } from "../checks/serve.js";
import { filmCodeOf } from "../film/code.js";
import type { FilmSidecar } from "../film/sidecar.js";

export type Codec = "av1" | "h264";

/** 30 frames a second halves the file against 60. */
export const FILM_FPS = 30;
/** Bar 02's take is 46 s. It must equal `TAKE` in `bars/02-letter/scene/take.ts` (no page hook exposes it); `--take` says another length. */
export const DEFAULT_TAKE = 46;
/**
 * The page's `main` is at most 1100 px wide with 16 px of padding, so a window 1096 wide gives the 16:10 box 1064 x 665 CSS px, both whole numbers (a
 * screenshot's clip is rounded to whole CSS px, so a half-pixel box would lose a row). At a device scale of 1920 / 1064 the box is 1920 x 1200 px.
 */
const WINDOW = { width: 1096, height: 900 };
const BOX_WIDTH = 1064;
const DEVICE_SCALE = 1920 / BOX_WIDTH;
/** Saved beside the frames: frames of another window or scale are not resumed. */
const SHAPE = `${WINDOW.width}x${WINDOW.height}@${DEVICE_SCALE.toFixed(6)}`;
/** The view's element, where the take plays. */
const DEFAULT_EL = "#letter";
/** How often (in frames) the sample file is saved while recording. */
const SAVE_EVERY = 50;
/** How long the page may take to build its view. */
const LOAD_MS = 60_000;
const CODECS: Codec[] = ["av1", "h264"];

/**
 * The seek time of frame `k`, in ms: `k * 100 / 3`, passed on UNROUNDED. The page's `stepTo` goes on from its last step only when the time is a
 * whole number of 1/60 s steps (50/3 ms); a rounded integer ms would silently replay from 0 for every frame.
 */
export const frameMs = (k: number): number => (k * 100) / 3;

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
  el?: string;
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
};

/** The warm pass's result (`warm.json` in the frames dir): the seconds at which the program count rose, over one continuous run from frame 0. */
type Warmed = Saved & { baseline: number; warm: number[] };

export type FilmResult = { frames: number; total: number; encoded: Codec[]; sidecar: string | null; framesDir: string };

const frameName = (k: number): string => String(k).padStart(5, "0") + ".png";

function barOf(root: string, page: string): { bar: string; dir: string; rel: string } {
  const rel = path.relative(path.resolve(root), path.resolve(root, page.split("?")[0] as string)).split(path.sep).join("/");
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
 * 1. Frames. Each is `stepTo(k * 100 / 3)` (forward from the last frame, so the cost is one frame, not a replay) and a PNG of the view's box, in `framesDir`.
 *    `budgetS` stops after that long; a rerun starts at the first missing frame (a fresh seek to the frame before it, then `stepTo` on).
 * 2. The warm pass (`warm: true`). One fresh page (with `?film-warm`, see `WARM_FLAG`) plays the whole take from 0 with no pictures and samples the program count after every frame. It is
 *    separate from the frames, so the warm list is one continuous series and never depends on how the recording was staged.
 * 3. One encode (`encode: "av1" | "h264"`), from the whole directory of frames. Each ends by writing the sidecar (it needs the warm pass).
 * With none of `budgetS`, `warm` and `encode`, it does all of them and then deletes the frames.
 */
export async function filmRecord(opts: FilmOpts): Promise<FilmResult> {
  const fps = opts.fps ?? FILM_FPS;
  const take = opts.take ?? DEFAULT_TAKE;
  if (!(fps > 0) || !(take > 0)) throw new Error(`film: --fps ${fps} and --take ${take} must be above 0`);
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
  writeJson(metaFile, meta);
  let start = resumeFrame(framesPresent(framesDir));

  const all = opts.budgetS === undefined && opts.encode === undefined && !opts.warm;
  const job = { root: opts.root, rel, look, total, fps, framesDir, el: opts.el ?? DEFAULT_EL };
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
    for (const codec of toEncode) {
      const t0 = Date.now();
      encodeFrames(codec, fps, framesDir, path.join(filmDir, `${look}.${codec}.mp4`));
      encoded.push(codec);
      log(`${look}.${codec}.mp4 encoded in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
      sidecar = writeSidecar({ root: path.resolve(opts.root), filmDir, framesDir, look, fps, take, code, warm: warmed.warm });
    }
  }
  if (all && !opts.keepFrames) rmSync(framesDir, { recursive: true, force: true });
  return { frames: start, total, encoded, sidecar, framesDir };
}

type Job = { root: string; rel: string; look: string; total: number; fps: number; framesDir: string; el: string };

/**
 * The recorder's own query flag for the warm pass (and only that): `?film-warm`. A bar's page that has a film treats it as "do not compile ahead of the first
 * draw" (bar 02: `makeFlightSide`'s `filmOn: "measure"`), so each program first built while the take plays shows as a rise from the cold count. Without it the
 * page's own load-time warm-up has compiled them all before the baseline is read and the list would name only what that warm-up missed. The stage still makes no
 * video under `?seek`. A page that does not know the flag ignores it.
 */
export const WARM_FLAG = "film-warm";

/** Opens the bar's page for the recorder on the machine's graphics card, waits for its view, and runs `body`. Closes only what it opened. */
async function withFilmPage<T>(j: Job, body: (h: PageHandle, began: number) => Promise<T>, flags: string[] = []): Promise<T> {
  const server = await serve(path.resolve(j.root));
  const began = Date.now();
  const q = ["seek", "stage-test", "headless", ...(j.look !== "take" ? [`look=${encodeURIComponent(j.look)}`] : []), ...flags].join("&");
  try {
    const h = await openPage(`${server.url}/${j.rel}?${q}`, { viewport: WINDOW, deviceScaleFactor: DEVICE_SCALE, hardwareGl: true });
    try {
      // The stage exists early, but a bar's view only after its models load (a kit look loads more): a seek before it draws nothing, and frames would be blank.
      await h.page
        .waitForFunction("window.__stage !== undefined && window.__stage.state().views.length > 0 && window.__stage.state().pending.count === 0", undefined, { timeout: LOAD_MS, polling: 100 })
        .catch((e: Error) => {
          throw new Error(`film: the page has no view after ${LOAD_MS / 1000} s, so there is nothing to record. Did its models load (for a kit look, has model-kit baked them)? ${e.message}`);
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
    await h.stage("seek", j.start === 0 ? 0 : frameMs(j.start - 1));
    log(`page ready, standing at frame ${Math.max(0, j.start - 1)} after ${((Date.now() - began) / 1000).toFixed(1)} s`);
    const box = await h.page.evaluate((sel) => {
      const r = document.querySelector(sel)?.getBoundingClientRect();
      return r ? { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) } : null;
    }, j.el);
    if (!box) throw new Error(`film: the page has no element ${j.el}`);
    let size: { w: number; h: number } | null = null;
    for (let k = j.start; k < j.total; k++) {
      if (k > 0) await h.stage("stepTo", frameMs(k));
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
 * The warm pass: one fresh page, the program count read before the first seek, then `seek(0)` and `stepTo` through every frame time with no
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
      await h.stage("stepTo", frameMs(k));
      series.push({ t: k / j.fps, programs: await programs() });
      if (k % 200 === 0) log(`warm pass: frame ${k} of ${j.total} at ${((Date.now() - began) / 1000).toFixed(1)} s`);
    }
    return { baseline, warm: warmList(series, baseline) };
  }, [WARM_FLAG]);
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
  writeFileSync(file, JSON.stringify(side) + "\n");
  return file;
}
