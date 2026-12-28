import { spawnSync } from "node:child_process";
import { mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { closeBrowser, openPage } from "../checks/harness.js";
import type { PageHandle } from "../checks/harness.js";
import { serve } from "../checks/serve.js";
import { waitFrames } from "../checks/check.js";
import { springEase } from "../clock/ease.js";
import type { Beat, Cue } from "../types.js";

/** Frames per second of a clip. */
export const DEFAULT_FPS = 24;
/** A 960 x 540 viewport at a device scale factor of 1. */
export const DEFAULT_SIZE = { w: 960, h: 540 };
/** A hand-off clip lasts 2 s unless told otherwise. */
export const DEFAULT_HANDOFF_SECONDS = 2;
/** A hand-off clip has at least 24 frames. */
const MIN_HANDOFF_FRAMES = 24;
/** A beat's clip ends `delay + dur + min(1.5, hold)` seconds in, with `hold` defaulting to 1.5, so 1.5 s after its last cue at most. */
const HOLD_SECONDS = 1.5;
/** The ffmpeg arguments: `-c:v libx264 -pix_fmt yuv420p -crf 31 -preset slow -movflags +faststart`. */
const FFMPEG_ARGS = ["-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "31", "-preset", "slow", "-movflags", "+faststart"];
/** A tolerance of 1e-6 at a clip's end. */
const EPS = 1e-6;
/** Stage frames drawn after the view is scrolled to, so it is built and drawn before the first still (`test/pages/handoff.test.ts` `hold`). */
const PIN_FRAMES = 3;

export type RecordOpts = {
  /** The folder the page is served from. */
  root: string;
  /** The page, a path inside `root`. */
  page: string;
  /** Record this scene (its beats in order, or one with `beat`). */
  scene?: string;
  /** Record this hand-off, progress 0 to 1. */
  handoff?: string;
  fps?: number;
  size?: { w: number; h: number };
  out: string;
  /** Scene mode: record only this beat. */
  beat?: number;
  /** Hand-off mode: the clip's length in seconds. */
  seconds?: number;
  /** Stop after this many frames. */
  frames?: number;
};

/** The clip, or why there is none. `failed`: ffmpeg was there and did not make it. */
export type Clip = { clip: string } | { clip: null; noClip: string; failed: boolean };
export type Recorded = { frames: number; dir: string } & Clip;

type Sheet = { beats: Beat[] };

const cueLength = (c: Cue): number => ("spring" in c ? springEase(c.spring.visualDuration, c.spring.bounce).dur : c.dur);

/** How long a beat's clip runs: its delay, its `dur` (default: the end of its last cue) and a hold of at most 1.5 s. */
export function beatSeconds(b: Beat): number {
  const dur = b.dur ?? b.cues.reduce((end, c) => Math.max(end, c.start + cueLength(c)), 0);
  return (b.delay ?? 0) + dur + Math.min(HOLD_SECONDS, b.hold ?? HOLD_SECONDS);
}

const name = (n: number): string => String(n).padStart(5, "0") + ".png";

/**
 * Steps a scene or a hand-off frame by frame under `?headless&stage-test` and writes numbered PNGs into `opts.out`, then `clip.mp4` when `ffmpeg`
 * is on the PATH (`encodeClip`). A scene is recorded in its own page, alone in the window (`?scene=<id>`), through `__stage.seekScene`. A hand-off is recorded
 * where it lives: its view is scrolled to the middle of the window and each frame is the view's box, with the progress pinned by `__stage.handoff`.
 */
export async function record(opts: RecordOpts): Promise<Recorded> {
  if ((opts.scene === undefined) === (opts.handoff === undefined)) throw new Error("record: give --scene <id> or --handoff <id>, not both and not neither");
  const fps = opts.fps ?? DEFAULT_FPS;
  const size = opts.size ?? DEFAULT_SIZE;
  if (!(fps > 0)) throw new Error(`record: --fps ${fps} is not above 0`);
  if (!(size.w >= 1 && size.h >= 1)) throw new Error(`record: --size ${size.w}x${size.h} has a side below 1`);
  const dir = path.resolve(opts.out);
  mkdirSync(dir, { recursive: true });
  // Remove only what an earlier run wrote here (the numbered frames and the clip), never the folder or anything else in it.
  for (const f of readdirSync(dir)) if (/^\d{5}\.png$/.test(f) || f === "clip.mp4") rmSync(path.join(dir, f));
  const server = await serve(path.resolve(opts.root));
  let count = 0;
  try {
    const [file, query = ""] = opts.page.split("?") as [string, string?];
    const rel = path.relative(path.resolve(opts.root), path.resolve(opts.root, file)).split(path.sep).join("/");
    const q = ["stage-test", "headless", ...(opts.scene !== undefined ? [`scene=${encodeURIComponent(opts.scene)}`] : []), query].filter((x) => x !== "").join("&");
    const h: PageHandle = await openPage(`${server.url}/${rel}?${q}`, { viewport: { width: size.w, height: size.h } });
    try {
      await h.page.waitForFunction("window.__stage !== undefined", undefined, { timeout: 15_000, polling: 100 });
      await waitFrames(h, 3);
      const limit = opts.frames ?? Infinity;
      const shot = async (clip?: { x: number; y: number; width: number; height: number }): Promise<void> => {
        writeFileSync(path.join(dir, name(count++)), await h.page.screenshot({ type: "png", ...(clip && { clip }) }));
      };
      if (opts.scene !== undefined) {
        const state = await h.stage<{ views: { id: string; sheet: Sheet }[] }>("state");
        const view = state.views.find((v) => v.id === opts.scene);
        if (!view) throw new Error(`record: the page has no view "${opts.scene}"`);
        const beats = view.sheet.beats.map((b, i) => [i, b] as const).filter(([i]) => opts.beat === undefined || i === opts.beat);
        if (beats.length === 0) throw new Error(`record: scene "${opts.scene}" has no beat ${opts.beat}`);
        for (const [i, b] of beats) {
          const n = Math.ceil(beatSeconds(b) * fps - EPS);
          for (let f = 0; f < n && count < limit; f++) {
            await h.stage("seekScene", opts.scene, i, f / fps);
            await shot();
          }
        }
      } else {
        const id = opts.handoff as string;
        const state = await h.stage<{ handoffs: { id: string; at: string }[] }>("state");
        const run = state.handoffs.find((x) => x.id === id);
        if (!run) throw new Error(`record: the page has no hand-off "${id}"`);
        await h.page.evaluate((at) => (window as unknown as { __stage: { element(id: string): Element | null } }).__stage.element(at)?.scrollIntoView({ block: "center", inline: "center" }), run.at);
        await waitFrames(h, PIN_FRAMES);
        const frames = Math.max(MIN_HANDOFF_FRAMES, Math.round((opts.seconds ?? DEFAULT_HANDOFF_SECONDS) * fps));
        const box = await h.page.evaluate((at) => {
          const r = (window as unknown as { __stage: { element(id: string): Element | null } }).__stage.element(at)?.getBoundingClientRect();
          return r ? { x: r.x, y: r.y, width: r.width, height: r.height } : null;
        }, run.at);
        if (!box) throw new Error(`record: the hand-off's view "${run.at}" has no box`);
        for (let k = 0; k <= frames && count < limit; k++) {
          // One frame at progress k / frames, with the grain seeded from that progress (like `--scene`), so two runs give the same pixels.
          await h.stage("handoffStill", id, k / frames, false, null);
          await shot(box);
        }
      }
    } finally {
      await h.close();
    }
  } finally {
    await closeBrowser();
    await server.close();
  }
  return { frames: count, dir, ...encodeClip(dir, fps, count) };
}

/** Encodes the `frames` numbered PNGs in `dir` into `clip.mp4`. A clip that failed is removed. */
export function encodeClip(dir: string, fps: number, frames: number): Clip {
  if (frames === 0) return { clip: null, noClip: "no frame was recorded", failed: false };
  const clip = path.join(dir, "clip.mp4");
  // yuv420p needs even sides: pad an odd one by a pixel.
  const run = spawnSync("ffmpeg", ["-y", "-loglevel", "error", "-framerate", String(fps), "-i", path.join(dir, "%05d.png"), "-vf", "pad=ceil(iw/2)*2:ceil(ih/2)*2", ...FFMPEG_ARGS, clip], { stdio: "inherit" });
  if (run.status === 0) return { clip };
  rmSync(clip, { force: true });
  if ((run.error as NodeJS.ErrnoException | undefined)?.code === "ENOENT") return { clip: null, noClip: "ffmpeg is not on the PATH", failed: false };
  const why = run.error ? `did not run: ${run.error.message}` : run.status === null ? `was stopped by ${run.signal}` : `failed with status ${run.status}`;
  return { clip: null, noClip: `ffmpeg ${why}`, failed: true };
}
