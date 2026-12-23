// The film checks: a bar that plays a recorded video first (`stage.film`, `stage-kit film`) must swap to live without a jump, never freeze,
// hand back to the video once when live falls behind, and play live alone when its video is stale.
//
// They are opt-in (`OPT_IN_CHECKS`, gate.ts): they need the machine's graphics card and take minutes, and `film-freeze` opens a visible window.
// Each page the checks open is a real viewer's page, with none of the gate's flags (`?stage-test`, `?seek` and `?headless` switch the film off),
// opened in a browser of its own (`hardwareGl`). Each check's pass/fail rule is a pure function (`seamVerdict`, `freezeVerdict`, `handbackVerdict`,
// `staleVerdict`) tested on fixtures in test/unit/film-checks.test.ts; the browser parts only measure.
//
// The page's `?look=` picks the look a check tests (none: `take`); `film-seam` with no `?look=` tests every look that has a film.

import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { Check, Finding, GateCtx } from "./check.js";
import { openPage, PLAYWRIGHT_MISSING } from "./harness.js";
import type { PageHandle } from "./harness.js";

/** The film's box, where the recorder plays the take and the stage puts the video (`DEFAULT_EL` in src/cli/film-record.ts). */
const FILM_EL = "#letter";
/** The recorder's window and device scale (`WINDOW`, `DEVICE_SCALE` in src/cli/film-record.ts): the box is then 1920 x 1200 device pixels, the size of the video, so a video pixel is a screen pixel. */
const WINDOW = { width: 1096, height: 900 };
const DEVICE_SCALE = 1920 / 1064;
/** The video's own sources, in the page's order and with the page's type strings (bars/02-letter/scene/film.ts `filmSources`). */
const SOURCE_TYPES = [
  { ext: "av1", type: "video/mp4; codecs=av01.0.08M.08" },
  { ext: "h264", type: "video/mp4; codecs=avc1.640028" },
] as const;

/** The seek time of video frame `k`, in ms, as the recorder made it (`frameMs` in src/cli/film-record.ts). */
const frameMs = (k: number): number => (k * 100) / 3;

// ---- the look a check tests ----

/** The looks that have a recording in `film/`: a `<look>.json` sidecar beside the videos (`code.json` is the checksum, not a look). */
export function filmLooks(pageFile: string): string[] {
  const dir = path.join(path.dirname(pageFile), "film");
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith(".json") && f !== "code.json")
    .map((f) => f.slice(0, -".json".length))
    .sort();
}

/** The look the page's address names (`?look=`), or `take`: the page with no look. */
export function lookOf(url: string): string {
  return new URL(url).searchParams.get("look") ?? "take";
}

/** `url` with its look and `extra` flags set: `take` has no `look` parameter. */
function lookUrl(url: string, look: string, extra = ""): string {
  const u = new URL(url);
  u.searchParams.delete("look");
  if (look !== "take") u.searchParams.set("look", look);
  const flags = extra ? "&" + extra : "";
  return u.toString() + (u.search ? flags : "?" + extra);
}

type Sidecar = { take: number; fps: number; warm: number[]; code: string };
const readSidecar = (pageFile: string, look: string): Sidecar => JSON.parse(readFileSync(path.join(path.dirname(pageFile), "film", `${look}.json`), "utf8")) as Sidecar;

/** The film's looks a check tests, or the `n/a` line that says why there are none. `all`: with no `?look=` on the page, every look; else the page's look only. */
function pickLooks(ctx: GateCtx, all: boolean): { looks: string[] } | { na: string } {
  const have = filmLooks(ctx.pageFile);
  if (have.length === 0) return { na: "the page has no film/ folder" };
  const url = ctx.url();
  const asked = new URL(url).searchParams.get("look");
  if (asked === null && all) return { looks: have };
  const look = asked ?? "take";
  if (!have.includes(look)) return { na: `the page's look "${look}" has no film (the looks with one: ${have.join(", ")})` };
  return { looks: [look] };
}

// ---- film-seam ----

/**
 * The seam limit, 0..255: the largest difference at their worst tenth that the swap may show, at any moment of any look.
 * src: measured on a desktop GPU in a headless Chromium window sized so the box is the video's 1920 x 1200, at 2, 16.5, 24, 30 and 40 s on `take` and `kit-sun`. The ten numbers were
 * take 5.76, 11.59, 5.59, 6.08, 6.07 and kit-sun 5.76, 12.93, 5.67, 8.31, 6.08, the same on a second run (the seek is exact). The worst is 12.93
 * (kit-sun at 16.5 s). The limit is the worst plus a quarter: 12.934 * 1.25 = 16.17. What the number holds is the video's softer detail (AV1 at crf 42);
 * the mean colour offset of every moment is under 0.8 of 255 in each channel. For scale, the planted fault of one video frame late reads 32.08 at 24 s.
 */
export const SEAM_LIMIT = 16.17;
/** The moments the seam is measured at, in seconds. */
export const SEAM_MOMENTS = [2, 16.5, 24, 30, 40];

export type SeamMeasurement = {
  look: string;
  /** The moment, seconds. */
  t: number;
  /** The video frame asked for and the one the browser showed (from the video's own `mediaTime`). */
  wantedFrame: number;
  shownFrame: number;
  /** The mean absolute difference, 0..255, over the worst tenth of the box's pixels (`worstTenthMean`). */
  worstTenth: number;
  /** Where the video sits against live, per channel (R, G, B), 0..255, signed: a colour jump shows as a mean offset. */
  offset: [number, number, number];
};

/**
 * The mean absolute difference over the worst 10% of pixels, on a 0..255 scale. `hist[s]` is how many pixels have a summed absolute difference of `s`
 * over R, G and B (0..765); a pixel's difference is `s / 3`. It takes the pixels from the largest difference down until a tenth of all are counted
 * (the last bin only in part) and averages them. A box with no pixels gives 0.
 */
export function worstTenthMean(hist: readonly number[]): number {
  const total = hist.reduce((a, b) => a + b, 0);
  if (total === 0) return 0;
  let need = total * 0.1;
  let sum = 0;
  const want = need;
  for (let s = hist.length - 1; s >= 0 && need > 0; s--) {
    const take = Math.min(hist[s] ?? 0, need);
    sum += take * s;
    need -= take;
  }
  return sum / want / 3;
}

/** The failures of a seam run: a moment over the limit, and a measurement that was not of the frame asked for (so a harness slip cannot pass). */
export function seamVerdict(ms: readonly SeamMeasurement[], limit: number): string[] {
  const out: string[] = [];
  for (const m of ms) {
    if (m.shownFrame !== m.wantedFrame) out.push(`film-seam: ${m.look} at ${m.t} s: the browser showed video frame ${m.shownFrame}, not frame ${m.wantedFrame}, so the measure compared the wrong picture`);
    else if (m.worstTenth > limit) out.push(`film-seam: ${m.look} at ${m.t} s: the video and live differ by ${m.worstTenth.toFixed(2)} of 255 at their worst tenth, over the limit ${limit.toFixed(2)}`);
  }
  return out;
}

/** In the page: decodes two PNGs (base64) and returns the histogram of summed absolute RGB differences and the mean signed difference per channel. */
async function diffInPage([a, b]: [string, string]): Promise<{ hist: number[]; offset: number[]; error?: string }> {
  const load = async (s: string): Promise<ImageData> => {
    const bmp = await createImageBitmap(await (await fetch("data:image/png;base64," + s)).blob(), { colorSpaceConversion: "none" });
    const c = new OffscreenCanvas(bmp.width, bmp.height);
    const g = c.getContext("2d", { willReadFrequently: true }) as OffscreenCanvasRenderingContext2D;
    g.drawImage(bmp, 0, 0);
    return g.getImageData(0, 0, bmp.width, bmp.height);
  };
  const x = await load(a);
  const y = await load(b);
  if (x.width !== y.width || x.height !== y.height) return { hist: [], offset: [], error: `sizes differ: ${x.width}x${x.height} against ${y.width}x${y.height}` };
  const hist = new Array<number>(766).fill(0);
  const sum = [0, 0, 0];
  const n = x.width * x.height;
  for (let i = 0; i < n * 4; i += 4) {
    const dr = (x.data[i] as number) - (y.data[i] as number);
    const dg = (x.data[i + 1] as number) - (y.data[i + 1] as number);
    const db = (x.data[i + 2] as number) - (y.data[i + 2] as number);
    hist[Math.abs(dr) + Math.abs(dg) + Math.abs(db)]!++;
    sum[0]! += dr;
    sum[1]! += dg;
    sum[2]! += db;
  }
  return { hist, offset: sum.map((v) => v / n) };
}

/** In the page: puts a paused `<video>` of the look in the film's box, as the film does (fills the box, no controls, same corners). */
function addVideoInPage([sel, base, look, sources]: [string, string, string, readonly { ext: string; type: string }[]]): Promise<boolean> {
  return new Promise((resolve, reject) => {
    const box = document.querySelector<HTMLElement>(sel);
    if (!box) return reject(new Error("no element " + sel));
    if (getComputedStyle(box).position === "static") box.style.position = "relative";
    const v = document.createElement("video");
    v.muted = true;
    v.playsInline = true;
    v.preload = "auto";
    v.loop = false;
    v.style.cssText = "position:absolute;left:0;top:0;width:100%;height:100%;display:block;object-fit:fill;pointer-events:none;border-radius:inherit;opacity:0";
    for (const s of sources) {
      const el = document.createElement("source");
      el.src = new URL("film/" + look + "." + s.ext + ".mp4", base).href;
      el.type = s.type;
      v.appendChild(el);
    }
    // A missing file fails its `<source>`, not the `<video>`: the last source's error ends the wait, and so does a timeout, so nothing waits for ever.
    const timer = setTimeout(() => reject(new Error("the video did not load in 15 s")), 15_000);
    v.addEventListener("loadeddata", () => (clearTimeout(timer), resolve(true)), { once: true });
    v.addEventListener("error", () => (clearTimeout(timer), reject(new Error("the video failed: " + (v.error && v.error.message)))), { once: true });
    (v.lastElementChild as HTMLElement).addEventListener("error", () => (clearTimeout(timer), reject(new Error("no source of the video could be loaded"))), { once: true });
    (window as unknown as { __filmVideo: HTMLVideoElement }).__filmVideo = v;
    box.appendChild(v);
  });
}

/** In the page: shows the frame at `time` and says which frame the browser presented (its `mediaTime`), or null when no frame callback came. The video is then visible over the live canvas. */
function showFrameInPage([time]: [number]): Promise<number | null> {
  return new Promise((resolve, reject) => {
    const v = (window as unknown as { __filmVideo: HTMLVideoElement }).__filmVideo;
    v.style.opacity = "1";
    let done = false;
    const finish = (mediaTime: number | null): void => {
      if (!done) {
        done = true;
        resolve(mediaTime);
      }
    };
    v.requestVideoFrameCallback((_now, meta) => finish(meta.mediaTime));
    v.addEventListener("seeked", () => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(() => finish(null), 400))), { once: true });
    v.addEventListener("error", () => reject(new Error("the video failed to seek")), { once: true });
    v.currentTime = time;
  });
}

type Box = { x: number; y: number; width: number; height: number };

/**
 * Measures the seam of one look: at each moment the video's frame, as the browser shows it in the film's box, against live's frame at the same
 * time (the page's own `seek`, in `?seek&stage-test&headless`, in the same window, graphics card and device scale). One page serves both: the video
 * is put over the box for the video's picture and hidden for live's. `frameShift` is the planted fault (the video frame that many after the one asked for).
 * `saveDir`: where to write each pair of pictures (a diagnostic).
 */
export async function measureSeam(
  url: string,
  look: string,
  pageFile: string,
  moments: readonly number[] = SEAM_MOMENTS,
  opts: { frameShift?: number; saveDir?: string; track?: Track } = {},
): Promise<SeamMeasurement[]> {
  const side = readSidecar(pageFile, look);
  const h = await openPage(lookUrl(url, look, "seek&stage-test&headless"), { viewport: WINDOW, deviceScaleFactor: DEVICE_SCALE, hardwareGl: true });
  const untrack = (opts.track ?? noTrack)(() => h.close());
  try {
    await h.page.waitForFunction("window.__stage !== undefined && window.__stage.state().views.length > 0 && window.__stage.state().pending.count === 0", undefined, { timeout: 120_000, polling: 100 });
    await h.page.evaluate(addVideoInPage, [FILM_EL, h.page.url(), look, SOURCE_TYPES] as [string, string, string, readonly { ext: string; type: string }[]]);
    const box = (await h.page.evaluate((sel) => {
      const r = document.querySelector(sel)?.getBoundingClientRect();
      return r ? { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) } : null;
    }, FILM_EL)) as Box | null;
    if (!box) throw new Error(`the page has no element ${FILM_EL}`);
    const out: SeamMeasurement[] = [];
    let first = true;
    for (const t of [...moments].sort((a, b) => a - b)) {
      const k = Math.round(t * side.fps);
      const wantedFrame = k + (opts.frameShift ?? 0);
      // Live first: the video hidden, the page's own clock at the frame's time (the recorder's own times, unrounded).
      await h.page.evaluate(() => {
        const v = (window as unknown as { __filmVideo: HTMLVideoElement }).__filmVideo;
        v.style.opacity = "0";
      });
      await h.stage(first ? "seek" : "stepTo", frameMs(k));
      first = false;
      const live = await h.page.screenshot({ type: "png", clip: box, timeout: 100_000 });
      // A quarter frame past the frame's own time, so the seek lands on this frame and not the one before it (a time on the edge may round either way).
      const mediaTime = await h.page.evaluate(showFrameInPage, [(wantedFrame + 0.25) / side.fps] as [number]);
      const video = await h.page.screenshot({ type: "png", clip: box, timeout: 100_000 });
      // No frame callback means the picture shown is unknown: -1, so the verdict fails it rather than trusting the seek.
      const shownFrame = mediaTime === null ? -1 : Math.round(mediaTime * side.fps);
      const d = await h.page.evaluate(diffInPage, [video.toString("base64"), live.toString("base64")] as [string, string]);
      if (d.error) throw new Error(d.error);
      out.push({ look, t, wantedFrame, shownFrame, worstTenth: worstTenthMean(d.hist), offset: d.offset.map((x) => Math.round(x * 100) / 100) as [number, number, number] });
      if (opts.saveDir) {
        writeFileSync(path.join(opts.saveDir, `${look}-${t}-video.png`), video);
        writeFileSync(path.join(opts.saveDir, `${look}-${t}-live.png`), live);
      }
    }
    return out;
  } finally {
    untrack();
    await h.close().catch(() => undefined);
  }
}

export const filmSeam: Check = {
  name: "film-seam",
  subject: "page",
  async run(ctx) {
    const pick = pickLooks(ctx, true);
    if ("na" in pick) return { failures: [], na: pick.na };
    const all: SeamMeasurement[] = [];
    for (const look of pick.looks) all.push(...(await measureSeam(ctx.url(), look, ctx.pageFile, ctx.seekMs !== null ? [ctx.seekMs / 1000] : SEAM_MOMENTS, { track: ctx.track })));
    if (all.length === 0) return { failures: ["film-seam: no moment was measured"] };
    const worst = Math.max(...all.map((m) => m.worstTenth));
    return { failures: seamVerdict(all, SEAM_LIMIT), warnings: [`film-seam: worst tenth ${worst.toFixed(2)} of 255 over ${all.length} moments (limit ${SEAM_LIMIT.toFixed(2)})`] };
  },
};

// ---- the in-page recorder the freeze and hand-back checks use ----

/**
 * Runs in the page before any script. `__filmRec` keeps, for each animation frame, what shows in the film's box (0 nothing yet, 1 the video, 2 live: the
 * video's own inline opacity, as `stage.film` sets it, 3 live with the video gone: the film went off) and, for each frame the video presented while it
 * showed (`requestVideoFrameCallback`), `[callback time, shown, presentedFrames, mediaTime, droppedVideoFrames, totalVideoFrames]`.
 * A 25 ms sampler adds the video's state for the hand-back check.
 */
export const REC_INIT = `(() => {
  const rec = { ticks: [], vf: [], samples: [] };
  window.__filmRec = rec;
  let seen = false;
  const hooked = new WeakSet();
  const video = () => document.querySelector(${JSON.stringify(FILM_EL)} + " video");
  const tick = (now) => {
    const v = video();
    let code = 0;
    if (v) {
      if (v.style.opacity === "1") { code = 1; seen = true; } else if (seen) code = 2;
      if (!hooked.has(v)) {
        hooked.add(v);
        const cb = (t, meta) => {
          const q = v.getVideoPlaybackQuality();
          rec.vf.push([t, v.style.opacity === "1" ? 1 : 0, meta.presentedFrames, meta.mediaTime, q.droppedVideoFrames, q.totalVideoFrames]);
          v.requestVideoFrameCallback(cb);
        };
        v.requestVideoFrameCallback(cb);
      }
    } else if (seen) code = 3;
    rec.ticks.push([now, code]);
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  setInterval(() => {
    const v = video();
    rec.samples.push(v ? [performance.now(), v.style.opacity === "1" ? 1 : 0, v.paused ? 1 : 0, v.currentTime, v.ended ? 1 : 0] : [performance.now(), -1, 1, 0, 0]);
  }, 25);
})()`;

/** Registers a close function with the gate (`GateCtx.track`) and returns the call that takes it back. The gate closes what is still registered when a check passes its bound. */
export type Track = (close: () => Promise<void>) => () => void;
const noTrack: Track = () => () => undefined;

// ---- film-freeze ----

/** A gap between two pictures shown: how long, when (ms since the first picture), in which phase. `end`: from the last picture to the take's end. */
export type Gap = { at: number; gap: number; phase: "video" | "live" | "swap to live" | "hand-back" | "end" };

/** What the page's recorder saw of one video callback: `[callback time ms, shown (1) or hidden (0), presentedFrames, mediaTime s, droppedVideoFrames, totalVideoFrames]`. */
export type VideoFrame = readonly [number, number, number, number, number, number];
/** One animation frame: `[time ms, what shows]` (0 nothing, 1 the video, 2 live, 3 live with the video removed). */
export type Tick = readonly [number, number];

/** No frame over 100 ms from load to the end. */
export const FREEZE_LIMIT_MS = 100;
/** Frames the video may skip (the frames its time passed but it did not present) in one interval: 3 skipped frames hold a frame for 133 ms, over the 100 ms freeze limit (2 hold it for exactly 100 ms and pass). */
export const SKIP_LIMIT = 3;
/** The film starts within a second of the load. */
export const FIRST_PICTURE_LIMIT_MS = 1000;
/**
 * The pictures a run must show before its verdict means anything. src: measured on bar 02's take on a desktop GPU: the video phase lasts about 2 s and
 * presented 19 frames in it at worst (a frame cap off, the warm-up judder), live runs 40 s or more at 60 Hz or faster (thousands of frames). A run with
 * fewer shows too little to have measured: a video that never presents, or a live phase that never draws.
 */
export const MIN_VIDEO_PICTURES = 15;
export const MIN_LIVE_PICTURES = 20;

type Ev = { t: number; kind: "L" | "V"; pf: number; m: number };

/** The pictures shown, in time order: live (an animation frame while live shows, the video gone or not) and video (a callback while the video shows). */
function pictures(ticks: readonly Tick[], vf: readonly VideoFrame[]): Ev[] {
  const evs: Ev[] = [];
  for (const [t, code] of ticks) if (code === 2 || code === 3) evs.push({ t, kind: "L", pf: 0, m: 0 });
  for (const [t, shown, pf, m] of vf) if (shown === 1) evs.push({ t, kind: "V", pf, m });
  return evs.sort((a, b) => a.t - b.t);
}

/**
 * The gaps between the pictures shown, from the page's recorder. A live picture is an animation frame while live shows (the video's element hidden, or
 * gone after the film went off). A video picture is a frame the video presented while it showed, counted by the video's own `presentedFrames` at each
 * `requestVideoFrameCallback`: a busy main thread delays the callback, not the video, so between two callbacks the video's gap is the time between them over
 * the frames it presented in that time (the mean gap of the interval: a lower bound of its longest; `videoSkips` finds the intervals that dropped frames).
 * 30 frames a second gives 33 ms whatever the delay; an interval that presented one frame in 250 ms gives 250. A gap that crosses from one kind of picture
 * to the other (the swap, the hand-back) is the time between the last picture of the one and the first of the other. The first picture starts the clock.
 * `endMs` (ms since the first picture): the take's end; the gap from the last picture to it is the last gap, so a picture that stands still to the end is one.
 */
export function shownGaps(ticks: readonly Tick[], vf: readonly VideoFrame[], endMs?: number): Gap[] {
  const evs = pictures(ticks, vf);
  const out: Gap[] = [];
  const start = evs[0]?.t ?? 0;
  for (let i = 1; i < evs.length; i++) {
    const a = evs[i - 1] as Ev;
    const b = evs[i] as Ev;
    let gap = b.t - a.t;
    let phase: Gap["phase"] = b.kind === "V" ? "video" : "live";
    if (a.kind === "V" && b.kind === "V") gap = b.pf > a.pf ? gap / (b.pf - a.pf) : gap;
    else if (a.kind !== b.kind) phase = a.kind === "V" ? "swap to live" : "hand-back";
    out.push({ at: b.t - start, gap, phase });
  }
  const last = evs[evs.length - 1];
  if (endMs !== undefined && last && endMs - (last.t - start) > 0) out.push({ at: endMs, gap: endMs - (last.t - start), phase: "end" });
  return out;
}

/** A place where the video's time passed frames it did not present: when (ms since the first picture) and how many frames. */
export type Skip = { at: number; skipped: number };

/**
 * The frames the video skipped, from consecutive video callbacks (no live picture between them): the frames its time passed (`mediaTime` apart, times
 * `fps`) less the frames it presented (`presentedFrames` apart). A callback delayed by a busy main thread skips nothing; a compositor that dropped frames
 * does. Two callbacks that a seek or a live stretch part (the media time goes back, or on faster than the clock) are not compared.
 */
export function videoSkips(ticks: readonly Tick[], vf: readonly VideoFrame[], fps: number): Skip[] {
  const evs = pictures(ticks, vf);
  const out: Skip[] = [];
  const start = evs[0]?.t ?? 0;
  for (let i = 1; i < evs.length; i++) {
    const a = evs[i - 1] as Ev;
    const b = evs[i] as Ev;
    if (a.kind !== "V" || b.kind !== "V") continue;
    const dm = (b.m - a.m) * 1000;
    if (dm < 0 || dm > b.t - a.t + 100) continue;
    const skipped = Math.round((dm * fps) / 1000) - (b.pf - a.pf);
    if (skipped > 0) out.push({ at: b.t - start, skipped });
  }
  return out;
}

/** The pictures shown: the video's presented frames while it showed, and the animation frames live drew. */
export function pictureCounts(ticks: readonly Tick[], vf: readonly VideoFrame[]): { video: number; live: number } {
  const evs = pictures(ticks, vf);
  let video = 0;
  let live = 0;
  for (let i = 0; i < evs.length; i++) {
    const b = evs[i] as Ev;
    if (b.kind === "L") live++;
    else {
      const prev = evs[i - 1];
      video += prev && prev.kind === "V" && b.pf > prev.pf ? b.pf - prev.pf : 1;
    }
  }
  return { video, live };
}

/** What a freeze run saw, as numbers the rule reads (`measureFreeze` fills it from the recorder). */
export type FreezeObs = {
  gaps: Gap[];
  skips: Skip[];
  pictures: { video: number; live: number };
  /** When the video was removed (ms since the first picture), or null: the film went off. */
  offAt: number | null;
  /** Milliseconds from the load to the first picture. */
  firstPictureMs: number;
  /** The take's length, ms. */
  takeMs: number;
};

/** The failures of a freeze run: too few pictures to have measured anything, a film that went off, a gap over the limit (the last gap and the swap's included), a video that skipped frames, a slow first picture. */
export function freezeVerdict(o: FreezeObs, limit = FREEZE_LIMIT_MS): string[] {
  const out: string[] = [];
  if (o.pictures.video < MIN_VIDEO_PICTURES) out.push(`film-freeze: the video showed ${o.pictures.video} pictures (at least ${MIN_VIDEO_PICTURES} are needed), so nothing was measured of it`);
  if (o.pictures.live > 0 && o.pictures.live < MIN_LIVE_PICTURES) out.push(`film-freeze: live showed ${o.pictures.live} pictures (at least ${MIN_LIVE_PICTURES} are needed), so nothing was measured of it`);
  if (o.offAt !== null && o.offAt < o.takeMs) out.push(`film-freeze: the film went off at ${(o.offAt / 1000).toFixed(2)} s of the film (its video was removed before the take's end at ${(o.takeMs / 1000).toFixed(0)} s)`);
  const over = o.gaps.filter((g) => g.gap > limit);
  if (over.length > 0) {
    const worst = over.reduce((a, b) => (b.gap > a.gap ? b : a));
    out.push(`film-freeze: ${over.length} gap${over.length === 1 ? "" : "s"} over ${limit} ms between pictures shown; the worst is ${worst.gap.toFixed(0)} ms at ${(worst.at / 1000).toFixed(2)} s of the film (${worst.phase})`);
  }
  const skips = o.skips.filter((s) => s.skipped >= SKIP_LIMIT);
  if (skips.length > 0) {
    const worst = skips.reduce((a, b) => (b.skipped > a.skipped ? b : a));
    out.push(`film-freeze: the video skipped ${SKIP_LIMIT} or more frames (${Math.round(SKIP_LIMIT * (1000 / 30))} ms or more) in ${skips.length} place${skips.length === 1 ? "" : "s"}; the worst is ${worst.skipped} frames at ${(worst.at / 1000).toFixed(2)} s of the film`);
  }
  if (o.firstPictureMs > FIRST_PICTURE_LIMIT_MS) out.push(`film-freeze: the first picture came ${(o.firstPictureMs / 1000).toFixed(2)} s after the load (the film starts within ${FIRST_PICTURE_LIMIT_MS / 1000} s)`);
  return out;
}

/** What `measureFreeze` returns: the observation the rule reads, and what the report line says besides. */
export type FreezeRun = {
  obs: FreezeObs;
  /** The longest animation-frame gap of the page's main thread, by what showed. */
  rafWorst: { video: number; live: number };
  /** The video's own counters at its last callback: dropped and total frames, and when (ms since the first picture) the dropped count rose. */
  quality: { dropped: number; total: number; droppedAt: { at: number; n: number }[] };
  /** The display's refresh rate read from the animation frames of a blank page (Hz), 0 when not measured. */
  hz: number;
};

async function launchVisible(capOff: boolean): Promise<import("playwright").Browser> {
  let pw: typeof import("playwright");
  try {
    pw = await import("playwright");
  } catch {
    throw new Error(PLAYWRIGHT_MISSING);
  }
  return pw.chromium.launch({ headless: false, args: ["--window-size=1920,1080", "--window-position=0,0", ...(capOff ? ["--disable-gpu-vsync", "--disable-frame-rate-limit"] : [])] });
}

/**
 * Plays the whole film in a visible window and reads what the viewer saw. Opens a real browser window for about the take's length.
 * `capOff` false (the check's verdict): a normal window, the frame rate capped to the display's, as a viewer has it. `capOff` true (the check's warning): the
 * cap off, so a gap is what a frame cost; it also makes the warm-up behind the video draw back to back. Measured on a desktop GPU with bar 02's take: cap off,
 * the video shows gaps of 158 to 292 ms while the scene warms behind it.
 * `initScripts`: extra page scripts (the planted faults of the tests of this check). `track`: the gate's hook, so a check past its bound closes this window.
 */
export async function measureFreeze(url: string, look: string, pageFile: string, opts: { capOff?: boolean; initScripts?: string[]; track?: Track } = {}): Promise<FreezeRun> {
  const side = readSidecar(pageFile, look);
  const browser = await launchVisible(opts.capOff ?? false);
  const untrack = (opts.track ?? noTrack)(() => browser.close());
  try {
    const context = await browser.newContext({ viewport: null });
    await context.addInitScript(REC_INIT);
    for (const s of opts.initScripts ?? []) await context.addInitScript(s);
    const page = await context.newPage();
    // The display's refresh rate: the animation frames of a blank page for half a second (meaningless with the cap off).
    await page.goto("about:blank");
    const hz = opts.capOff
      ? 0
      : await page.evaluate(
          () =>
            new Promise<number>((resolve) => {
              let n = 0;
              let t0 = -1;
              const f = (now: number): void => {
                if (t0 < 0) t0 = now;
                else n++;
                if (now - t0 >= 500) resolve((n * 1000) / (now - t0));
                else requestAnimationFrame(f);
              };
              requestAnimationFrame(f);
            }),
        );
    await page.goto(lookUrl(url, look));
    // The film is over `take` seconds after its first picture (live runs on the wall clock after the swap); a second and a half more, for the end to show.
    const deadline = Date.now() + (side.take + 60) * 1000;
    let firstAt: number | null = null;
    for (;;) {
      const r = (await page.evaluate(() => {
        const rec = (window as unknown as { __filmRec: { ticks: number[][] } }).__filmRec;
        const f = rec.ticks.find((t) => t[1] !== 0);
        return { now: performance.now(), first: f ? (f[0] as number) : null };
      })) as { now: number; first: number | null };
      firstAt = r.first;
      if (firstAt !== null && r.now >= firstAt + (side.take + 1.5) * 1000) break;
      if (Date.now() > deadline) throw new Error(`the film showed no picture, or did not finish, within ${side.take + 60} s`);
      await page.waitForTimeout(500);
    }
    const rec = (await page.evaluate(() => (window as unknown as { __filmRec: { ticks: number[][]; vf: number[][] } }).__filmRec)) as unknown as { ticks: Tick[]; vf: VideoFrame[] };
    const takeMs = side.take * 1000;
    const first = pictures(rec.ticks, rec.vf)[0]?.t ?? 0;
    const gone = rec.ticks.find((t) => t[1] === 3);
    const raf = { video: 0, live: 0 };
    for (let i = 1; i < rec.ticks.length; i++) {
      const [t, code] = rec.ticks[i] as Tick;
      const g = t - (rec.ticks[i - 1] as Tick)[0];
      if (code === 1) raf.video = Math.max(raf.video, g);
      else if (code === 2 || code === 3) raf.live = Math.max(raf.live, g);
    }
    const droppedAt: { at: number; n: number }[] = [];
    let prev = 0;
    for (const f of rec.vf) {
      if (f[4] > prev) droppedAt.push({ at: f[0] - first, n: f[4] - prev });
      prev = f[4];
    }
    const lastQ = rec.vf[rec.vf.length - 1];
    return {
      obs: {
        gaps: shownGaps(rec.ticks, rec.vf, takeMs),
        skips: videoSkips(rec.ticks, rec.vf, side.fps),
        pictures: pictureCounts(rec.ticks, rec.vf),
        offAt: gone ? gone[0] - first : null,
        firstPictureMs: firstAt ?? 0,
        takeMs,
      },
      rafWorst: raf,
      quality: { dropped: lastQ?.[4] ?? 0, total: lastQ?.[5] ?? 0, droppedAt },
      hz,
    };
  } finally {
    untrack();
    await browser.close().catch(() => undefined);
  }
}

/** One line on a freeze run: the pictures, the worst gap, the skipped frames, the video's counters and where they rose, the refresh rate. */
function freezeLine(label: string, r: FreezeRun): string {
  const o = r.obs;
  const w = o.gaps.length > 0 ? o.gaps.reduce((a, b) => (b.gap > a.gap ? b : a)) : null;
  const skipped = o.skips.reduce((a, s) => a + s.skipped, 0);
  const worstSkip = o.skips.reduce((a, s) => (s.skipped > a ? s.skipped : a), 0);
  const where = r.quality.droppedAt.slice(0, 6).map((d) => `${d.n} at ${(d.at / 1000).toFixed(2)} s`).join(", ");
  return `film-freeze ${label}: ${o.pictures.video} video and ${o.pictures.live} live pictures; worst gap ${w ? `${w.gap.toFixed(0)} ms at ${(w.at / 1000).toFixed(2)} s (${w.phase})` : "none"}; ${o.gaps.filter((g) => g.gap > 50).length} over 50 ms; the swap's own gap ${o.gaps.filter((g) => g.phase === "swap to live").map((g) => g.gap.toFixed(0) + " ms").join(", ") || "none"}; the video skipped ${skipped} frames in ${o.skips.length} places (worst ${worstSkip}); its counters: ${r.quality.dropped} dropped of ${r.quality.total} total${where ? ` (rose: ${where})` : ""}; the first picture ${(o.firstPictureMs / 1000).toFixed(2)} s after load; the page's own longest frame gap ${r.rafWorst.video.toFixed(0)} ms while the video showed, ${r.rafWorst.live.toFixed(0)} ms while live showed${r.hz > 0 ? `; display ${r.hz.toFixed(0)} Hz (the check assumes about 60)` : ""}`;
}

export const filmFreeze: Check = {
  name: "film-freeze",
  subject: "page",
  async run(ctx) {
    const pick = pickLooks(ctx, false);
    if ("na" in pick) return { failures: [], na: pick.na };
    const look = pick.looks[0] as string;
    // The verdict: a window as a viewer has it (the frame cap on). Then the same film with the cap off, a warning only: the warm-up behind the video then draws back to back.
    const capped = await measureFreeze(ctx.url(), look, ctx.pageFile, { track: ctx.track });
    const free = await measureFreeze(ctx.url(), look, ctx.pageFile, { capOff: true, track: ctx.track });
    return {
      failures: freezeVerdict(capped.obs),
      warnings: [freezeLine(`${look} (frame cap on)`, capped), freezeLine(`${look} (frame cap off, a warning only)`, free), ...freezeVerdict(free.obs).map((l) => l.replace("film-freeze:", "film-freeze (frame cap off, a warning only):"))],
    };
  },
};

// ---- film-handback ----

/**
 * The processor slowdown for the hand-back check (`Emulation.setCPUThrottlingRate`), applied once live shows. The design called for 6x, but on a desktop GPU
 * (a 1096 x 900 window at device scale 1, bar 02's take) live did NOT hand back at 6x in 74 s of live play (one run), handed back
 * at 10x in one run (at 9.9 s) and not in the next (74 s), and handed back at 20x within 2 s of the slowdown in both runs that were made. 20x is the
 * smallest of 6, 10 and 20 that hands back every time. The hand-back thresholds (src/stage/film.ts) are not touched.
 */
export const HANDBACK_RATE = 20;

/** One look at the video, every 25 ms: when (ms), shown (1 the video is up, 0 it is not, -1 no video), whether it is paused, its time (s), whether it ended. */
export type Sample = readonly [number, number, number, number, number];

export type HandbackObs = {
  samples: readonly Sample[];
  /** The take's length, s. */
  take: number;
  /** When the processor was slowed (ms on the page's clock), or null: the page never went live, so it was not slowed. */
  slowedAt: number | null;
  rate: number;
};

/** What the samples show, in order, each state once: `video` (up), `live` (the video down after it was up) and `gone` (the video element removed). */
export function shownSequence(samples: readonly Sample[]): ("video" | "live" | "gone")[] {
  const seq: ("video" | "live" | "gone")[] = [];
  let seen = false;
  for (const [, shown] of samples) {
    const s = shown === 1 ? "video" : shown === -1 ? (seen ? "gone" : null) : seen ? "live" : null;
    if (s === null) continue;
    if (s === "video") seen = true;
    if (seq[seq.length - 1] !== s) seq.push(s);
  }
  return seq;
}

/** The failures of a hand-back run: the picture must go video, live, video (one swap, one hand-back) and the video must play to the take's end. */
export function handbackVerdict(o: HandbackObs): string[] {
  const seq = shownSequence(o.samples);
  const text = seq.join(" -> ") || "nothing shown";
  const swaps = seq.filter((s, i) => s === "live" && seq[i - 1] === "video").length;
  const backs = seq.filter((s, i) => s === "video" && seq[i - 1] === "live").length;
  const last = o.samples[o.samples.length - 1];
  if (seq[0] !== "video") return [`film-handback: the video never showed (${text})`];
  if (seq.includes("gone")) return [`film-handback: the film went off (its video was removed): ${text}`];
  if (swaps === 0) return [`film-handback: the page never went live, so no hand-back could be tested (${text})`];
  if (backs === 0) return [`film-handback: live did not hand back to the video under a ${o.rate}x slower processor (${text})`];
  if (swaps > 1 || backs > 1) return [`film-handback: the picture changed between video and live more than once: ${text}`];
  // One swap and one hand-back leave the video showing; it must then play to the take's end.
  if (!last || !(last[4] === 1 || last[3] >= o.take - 0.2)) return [`film-handback: the video did not play on to its end (it stood at ${last ? last[3].toFixed(2) : "?"} s of ${o.take} s)`];
  return [];
}

/**
 * Plays the film with the processor at full speed until live shows, then slows it by `rate` (CDP `Emulation.setCPUThrottlingRate`) and watches the
 * video's state to the end of the film. Slowing it only after the swap tests the hand-back, not the swap: a processor slow from load may never finish the warm-up.
 */
export async function measureHandback(url: string, look: string, pageFile: string, rate = HANDBACK_RATE, track: Track = noTrack): Promise<HandbackObs> {
  const side = readSidecar(pageFile, look);
  const h = await openPage(lookUrl(url, look), { viewport: WINDOW, hardwareGl: true, initScripts: [REC_INIT] });
  const untrack = track(() => h.close());
  try {
    const cdp = await h.page.context().newCDPSession(h.page);
    const deadline = Date.now() + (side.take + 30) * 1000;
    let slowedAt: number | null = null;
    const read = (): Promise<{ now: number; last: Sample | null; seq: string }> =>
      h.page.evaluate(() => {
        const r = (window as unknown as { __filmRec: { samples: number[][] } }).__filmRec;
        const last = r.samples[r.samples.length - 1] ?? null;
        return { now: performance.now(), last: last as unknown as Sample | null, seq: r.samples.some((s) => s[1] === 1) ? "seen" : "" };
      });
    let wentLive = false;
    for (;;) {
      const r = await read();
      if (r.last && r.seq === "seen" && r.last[1] !== 1) wentLive = true;
      if (wentLive && slowedAt === null) {
        await cdp.send("Emulation.setCPUThrottlingRate", { rate });
        slowedAt = r.now;
      }
      if (r.last && r.last[4] === 1 && r.seq === "seen") break;
      if (Date.now() > deadline) break;
      await h.page.waitForTimeout(100);
    }
    const samples = (await h.page.evaluate(() => (window as unknown as { __filmRec: { samples: number[][] } }).__filmRec.samples)) as unknown as Sample[];
    return { samples, take: side.take, slowedAt, rate };
  } finally {
    untrack();
    await h.close().catch(() => undefined);
  }
}

export const filmHandback: Check = {
  name: "film-handback",
  subject: "page",
  async run(ctx) {
    const pick = pickLooks(ctx, false);
    if ("na" in pick) return { failures: [], na: pick.na };
    const look = pick.looks[0] as string;
    const o = await measureHandback(ctx.url(), look, ctx.pageFile, HANDBACK_RATE, ctx.track);
    return { failures: handbackVerdict(o), warnings: [`film-handback: ${look}: ${shownSequence(o.samples).join(" -> ")} under a ${o.rate}x slower processor from ${((o.slowedAt ?? 0) / 1000).toFixed(1)} s`] };
  },
};

// ---- film-stale ----

export type StaleObs = {
  /** The control run (the unchanged `film/code.json`): the video showed at first. */
  controlShown: boolean;
  /** The stale run (`film/code.json` answers another code): whether the video ever showed or played, whether one is left showing, and whether live drew. */
  videoEverShown: boolean;
  videoLeft: boolean;
  liveDrew: boolean;
  /** The console messages of the stale run that name the film. */
  messages: string[];
};

/** The failures of a stale run: the control must have shown a video, the stale page must have shown none, drawn live and said why. */
export function staleVerdict(o: StaleObs): string[] {
  if (!o.controlShown) return ["film-stale: the unchanged film never showed its video, so a page with no film would pass this check"];
  const out: string[] = [];
  if (o.videoEverShown) out.push("film-stale: a film recorded from other take code showed its video");
  else if (o.videoLeft) out.push("film-stale: a film recorded from other take code left a video playing");
  if (!o.liveDrew) out.push("film-stale: the page with a stale film drew nothing live");
  if (!o.messages.some((m) => /film off/.test(m) && /stale/.test(m))) out.push(`film-stale: no console message says the film is off as stale (the film messages: ${o.messages.length > 0 ? o.messages.join(" | ") : "none"})`);
  return out;
}

/** In the page: the film's `<video>` now (opacity 1 is the stage's own "showing"). */
function videoNowInPage(sel: string): { shown: boolean; paused: boolean; time: number } | null {
  const v = document.querySelector<HTMLVideoElement>(sel + " video");
  return v ? { shown: v.style.opacity === "1", paused: v.paused, time: v.currentTime } : null;
}

async function watchVideo(h: PageHandle, ms: number, stopWhenShown: boolean): Promise<{ shown: boolean; left: boolean }> {
  let shown = false;
  const until = Date.now() + ms;
  let left = false;
  while (Date.now() < until) {
    const v = await h.page.evaluate(videoNowInPage, FILM_EL);
    // Ever showing, or playing past half a second (a video made at the page's start plays for a moment before the film reads its sidecar and takes it away).
    if (v !== null && (v.shown || (!v.paused && v.time > 0.5))) left = true;
    if (v?.shown) shown = true;
    if (shown && stopWhenShown) break;
    await h.page.waitForTimeout(100);
  }
  return { shown, left };
}

/** Plays bar `look` with its `film/code.json` answered as it is (the control) and answered with another code (the stale run). */
export async function measureStale(url: string, look: string, track: Track = noTrack): Promise<StaleObs> {
  const h = await openPage(lookUrl(url, look), { viewport: WINDOW, hardwareGl: true });
  const untrack = track(() => h.close());
  try {
    const context = h.page.context();
    const messages: string[] = [];
    h.page.on("console", (m) => {
      if (/film/i.test(m.text())) messages.push(m.text());
    });
    // The control: the same route, answered as the page's own file does.
    await context.route("**/film/code.json", (route) => route.continue());
    await h.page.reload({ waitUntil: "load" });
    const control = await watchVideo(h, 20_000, true);
    messages.length = 0;
    // The stale run: the checksum the page builds now differs from the one in the video's sidecar.
    await context.unroute("**/film/code.json");
    await context.route("**/film/code.json", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ code: "a-take-code-that-is-not-the-recorded-one" }) }));
    await h.page.reload({ waitUntil: "load" });
    // The film reads its sidecar at once and ends in the first seconds: watch the video for six.
    const stale = await watchVideo(h, 6_000, false);
    const clip = (await h.page.evaluate((sel) => {
      const r = document.querySelector(sel)?.getBoundingClientRect();
      return r ? { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) } : null;
    }, FILM_EL)) as Box | null;
    let liveDrew = false;
    if (clip) {
      const a = await h.page.screenshot({ type: "png", clip });
      await h.page.waitForTimeout(1_000);
      const b = await h.page.screenshot({ type: "png", clip });
      liveDrew = !a.equals(b);
    }
    return { controlShown: control.shown, videoEverShown: stale.shown, videoLeft: stale.left, liveDrew, messages: [...messages] };
  } finally {
    untrack();
    await h.close().catch(() => undefined);
  }
}

export const filmStale: Check = {
  name: "film-stale",
  subject: "page",
  async run(ctx) {
    const pick = pickLooks(ctx, false);
    if ("na" in pick) return { failures: [], na: pick.na };
    const look = pick.looks[0] as string;
    const o = await measureStale(ctx.url(), look, ctx.track);
    return { failures: staleVerdict(o) } satisfies Finding;
  },
};
