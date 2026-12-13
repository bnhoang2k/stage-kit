// Stage.film on a fixture: an 8 s run whose video is recorded once by `stage-kit film` (the recorder's own page and warm pass), then played
// in the page. The recording is cached under test-results/film-fixture, keyed by the take code, so only the first run pays for it.
import { execFile } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, copyFileSync } from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeBrowser, openPage } from "../../src/checks/harness.ts";
import type { PageHandle } from "../../src/checks/harness.ts";
import { serve } from "../../src/checks/serve.ts";
import { filmCodeOf } from "../../src/film/code.ts";

const run = promisify(execFile);
const ROOT = path.resolve(import.meta.dirname, "../..");
/** A repo of its own for the fixture: its `bars/film` page is the recorder's page, and its `dist`, `src` and `node_modules` are links to ours. */
const SCRATCH = path.join(ROOT, "test-results/film-fixture");
const CLI = path.join(ROOT, "dist/src/cli/stage-kit.js");
/** Long enough that a busy machine (the page's software drawing is slow) still warms and goes live before the film ends. */
const TAKE = 8;

let server: Awaited<ReturnType<typeof serve>>;
/** While a gate is set, requests for the video wait for it (the stall tests). */
let videoGate: Promise<void> | null = null;

type Sidecar = { take: number; warm: number[]; code: string };
let side: Sidecar;

beforeAll(async () => {
  mkdirSync(path.join(SCRATCH, "bars/film"), { recursive: true });
  for (const [name, target] of [["dist", "dist"], ["node_modules", "node_modules"], ["src", "src"]] as const) {
    const link = path.join(SCRATCH, name);
    if (!existsSync(link)) symlinkSync(path.join(ROOT, target), link);
  }
  // The page and its source (the source stands for the bar's page.ts in the take code).
  copyFileSync(path.join(ROOT, "test/pages/fixtures/film.html"), path.join(SCRATCH, "bars/film/index.html"));
  copyFileSync(path.join(ROOT, "test/pages/fixtures/film.ts"), path.join(SCRATCH, "bars/film/page.ts"));
  const sidecar = path.join(SCRATCH, "bars/film/film/take.json");
  const code = filmCodeOf(SCRATCH, "film");
  const fresh = (): boolean => existsSync(sidecar) && (JSON.parse(readFileSync(sidecar, "utf8")) as Sidecar).code === code && (JSON.parse(readFileSync(sidecar, "utf8")) as Sidecar).take === TAKE && existsSync(path.join(SCRATCH, "bars/film/film/take.av1.mp4"));
  if (!fresh()) {
    rmSync(path.join(SCRATCH, "bars/film/film"), { recursive: true, force: true });
    await run("node", [CLI, "film", "bars/film/index.html", "--take", String(TAKE)], { cwd: SCRATCH, timeout: 110_000, maxBuffer: 1 << 26 });
  }
  await run("node", [CLI, "film-hash", "film"], { cwd: SCRATCH });
  side = JSON.parse(readFileSync(sidecar, "utf8")) as Sidecar;
  server = await serve(SCRATCH, 0, {
    intercept: async (req) => {
      if (videoGate && /\.mp4$/.test(req.url ?? "")) await videoGate;
      return false;
    },
  });
}, 120_000);
afterAll(async () => {
  await closeBrowser();
  await server?.close();
});

/**
 * Runs in every page before its scripts. `__hold(on)` holds back the page's frame requests, as a hidden tab does, until released (`?hold` starts
 * held); `__hide(on)` sets `document.hidden` (`?hide` starts hidden). `__log` is one sample per frame: the film's state, the page clock and the video.
 */
const GATE = `(() => {
  const raf = window.requestAnimationFrame.bind(window);
  let held = [];
  let hold = /[?&]hold\\b/.test(location.search);
  window.__hold = (on) => { hold = on; if (!on) { const h = held; held = []; for (const cb of h) raf(cb); } };
  window.requestAnimationFrame = (cb) => { if (hold) { held.push(cb); return held.length; } return raf(cb); };
  let hidden = /[?&]hide\\b/.test(location.search);
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
  window.__hide = (on) => { hidden = on; document.dispatchEvent(new Event('visibilitychange')); };
  window.__log = [];
  const sample = () => {
    const fx = window.__fx;
    const v = document.querySelector('#letter video');
    window.__log.push({ ms: performance.now(), st: fx ? fx.film.state() : null, clock: fx ? fx.stage.now() : null, vt: v ? v.currentTime : null, op: v ? v.style.opacity : null, paused: v ? v.paused : null });
    raf(sample);
  };
  raf(sample);
})();`;

type Sample = { ms: number; st: string | null; clock: number | null; vt: number | null; op: string | null; paused: boolean | null };
type Draw = { t: number; clock: number; vt: number | null; state: string; frame: number };

async function open(query = "", init: string[] = []): Promise<PageHandle> {
  const h = await openPage(`${server.url}/bars/film/index.html${query ? "?" + query : ""}`, { viewport: { width: 480, height: 400 }, initScripts: [GATE, ...init] });
  await h.page.waitForFunction("window.__fx !== undefined || window.__stage !== undefined", undefined, { timeout: 15_000, polling: 50 }).catch(() => undefined);
  return h;
}
const filmState = (h: PageHandle): Promise<string> => h.page.evaluate("window.__fx.film.state()");
const draws = (h: PageHandle): Promise<Draw[]> => h.page.evaluate("window.__fx.draws");
const log = (h: PageHandle): Promise<Sample[]> => h.page.evaluate("window.__log");
/** Waits for the film's state. On a timeout the error says where the film stood: the last frames, the video and the scene's draws. */
async function waitState(h: PageHandle, want: string, timeout = 20_000): Promise<void> {
  try {
    await h.page.waitForFunction(`window.__fx.film.state() === ${JSON.stringify(want)}`, undefined, { timeout, polling: 25 });
  } catch (e) {
    const where = await h.page
      .evaluate(`(() => { const v = document.querySelector('#letter video'); return { state: window.__fx.film.state(), draws: window.__fx.draws.length, video: v && { t: v.currentTime, ready: v.readyState, paused: v.paused, ended: v.ended, net: v.networkState, err: v.error && v.error.message }, last: window.__log.slice(-3) }; })()`)
      .catch(() => "the page is gone");
    throw new Error(`the film never reached ${want}: ${JSON.stringify(where)}\n${String(e)}`);
  }
}
const hasVideo = (h: PageHandle): Promise<boolean> => h.page.evaluate("document.querySelector('#letter video') !== null");
const vt = (h: PageHandle): Promise<number> => h.page.evaluate("document.querySelector('#letter video').currentTime");
/** The clock never goes back, and is never ahead of the time since the first frame (a jump to a wrong time would put it there). */
function expectClockForward(l: Sample[], slack = 0.2): void {
  const k = l.filter((s) => s.clock !== null);
  for (let i = 0; i < k.length; i++) {
    if (i > 0) expect(k[i]!.clock!).toBeGreaterThanOrEqual(k[i - 1]!.clock! - 1e-9);
    expect(k[i]!.clock!).toBeLessThanOrEqual((k[i]!.ms - l[0]!.ms) / 1000 + slack);
  }
}
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

describe("film: the fixture", () => {
  it("the recorded film has the warm list the test reads", () => {
    expect(side.take).toBe(TAKE);
    expect(side.warm.length).toBe(2);
    expect(side.warm[0]).toBe(0);
    expect(side.warm[1]).toBeGreaterThan(1.4);
  });
});

describe("film: the hand-over", () => {
  it("starts as the video within 1 s of load, and live takes over", async () => {
    const h = await open();
    try {
      await waitState(h, "live");
      const l = await log(h);
      const t0 = l[0]!.ms;
      // Within the first second the video shows (state video, opacity 1, past time 0).
      const early = l.filter((s) => s.ms - t0 < 1000 && s.st === "video" && s.op === "1" && (s.vt ?? 0) > 0);
      expect(early.length).toBeGreaterThan(0);
    } finally {
      await h.close();
    }
  });

  it("live takes over only after every moment of the warm list is drawn, one per frame, in order", async () => {
    const h = await open();
    try {
      await waitState(h, "live");
      const d = await draws(h);
      const video = d.filter((x) => x.state === "video");
      const live = d.filter((x) => x.state === "live");
      expect(live.length).toBeGreaterThan(0);
      // Every draw made while the video showed is a warm draw, at the sidecar's moments in its order, each on its own frame.
      expect(video.map((x) => x.t)).toHaveLength(side.warm.length);
      video.forEach((x, i) => expect(x.t).toBeCloseTo(side.warm[i]!, 9));
      expect(new Set(video.map((x) => x.frame)).size).toBe(video.length);
      // ... and all of them come before the first live draw.
      expect(d.indexOf(live[0]!)).toBe(video.length);
    } finally {
      await h.close();
    }
  });

  it("at the swap the page clock and the run equal the video's time, within one video frame", async () => {
    const h = await open();
    try {
      await waitState(h, "live");
      const first = (await draws(h)).find((x) => x.state === "live")!;
      expect(first.vt).not.toBeNull();
      expect(Math.abs(first.clock - first.vt!)).toBeLessThanOrEqual(1 / 30);
      expect(Math.abs(first.t - first.clock)).toBeLessThan(1e-6);
      // The video is hidden in the frame live draws, and the clock goes on from there.
      await sleep(300);
      const l = await log(h);
      const live = l.filter((s) => s.st === "live");
      expect(live[0]!.op).toBe("0");
      expectClockForward(l);
    } finally {
      await h.close();
    }
  });
});

describe("film: the cases that play live", () => {
  /** The film is off at once, the video is not in the page, and the view plays live (its scene draws in state "off"). */
  async function expectLiveOnly(h: PageHandle): Promise<void> {
    await h.page.waitForFunction("window.__fx.draws.length > 0", undefined, { timeout: 15_000, polling: 25 });
    expect(await filmState(h)).toBe("off");
    expect(await hasVideo(h)).toBe(false);
    const d = await draws(h);
    expect(d.every((x) => x.state === "off")).toBe(true);
    // Live starts at the run's start: nothing was held back.
    expect(d[0]!.t).toBeLessThan(0.5);
  }

  it("a sidecar whose code differs (a stale video) is not used, and one message says why", async () => {
    const h = await open("code=stale");
    const messages: string[] = [];
    h.page.on("console", (m) => messages.push(m.text()));
    try {
      await h.page.reload();
      await h.page.waitForFunction("window.__fx !== undefined", undefined, { timeout: 15_000 });
      await waitState(h, "off");
      await expectLiveOnly(h);
      expect(messages.filter((m) => m.includes("film off"))).toHaveLength(1);
      expect(messages.find((m) => m.includes("film off"))).toContain("stale");
    } finally {
      await h.close();
    }
  });

  it("a video that is not there (404) leaves the page live", async () => {
    const h = await open("src=film/nothing.mp4");
    try {
      await waitState(h, "off");
      await expectLiveOnly(h);
    } finally {
      await h.close();
    }
  });

  it("autoplay refused: the page is live", async () => {
    const refuse = `HTMLMediaElement.prototype.play = function () { return Promise.reject(new DOMException('blocked', 'NotAllowedError')); };`;
    const h = await open("", [refuse]);
    try {
      await waitState(h, "off");
      await expectLiveOnly(h);
    } finally {
      await h.close();
    }
  });

  it.each(["headless", "seek", "stage-test"])("?%s never uses the video", async (flag) => {
    const h = await open(flag);
    try {
      expect(await filmState(h)).toBe("off");
      expect(await hasVideo(h)).toBe(false);
      if (flag === "stage-test") expect(await h.stage<string>("film")).toBe("off");
    } finally {
      await h.close();
    }
  });

  it("reduced motion never uses the video", async () => {
    const h = await open();
    try {
      await h.page.emulateMedia({ reducedMotion: "reduce" });
      await h.page.reload();
      await h.page.waitForFunction("window.__fx !== undefined", undefined, { timeout: 15_000 });
      expect(await filmState(h)).toBe("off");
      expect(await hasVideo(h)).toBe(false);
    } finally {
      await h.close();
    }
  });

  it("no WebGL2: the video plays the whole film and the state stays video to the end", async () => {
    const h = await open("nowebgl2");
    try {
      await h.page.waitForFunction("window.__fx !== undefined", undefined, { timeout: 15_000 });
      await h.page.waitForFunction("document.querySelector('#letter video')?.ended === true", undefined, { timeout: 20_000, polling: 100 });
      expect(await filmState(h)).toBe("video");
      expect(await h.page.evaluate("document.querySelector('#letter video').style.opacity")).toBe("1");
      expect(await hasVideo(h)).toBe(true);
    } finally {
      await h.close();
    }
  });

  it("no WebGL2 and no filmFallback option: createStage throws as it always did, and no video is made", async () => {
    const h = await open("nowebgl2&nofallback");
    try {
      await h.page.waitForFunction("window.__threw !== undefined || window.__fx !== undefined", undefined, { timeout: 15_000, polling: 50 });
      expect(await h.page.evaluate("window.__fx === undefined")).toBe(true);
      expect(String(await h.page.evaluate("window.__threw"))).toMatch(/WebGL/i);
      expect(await hasVideo(h)).toBe(false);
    } finally {
      await h.close();
    }
  });
});

/** The film's states over the samples, in order, with repeats folded: a run that swapped once each way reads video, live, video-final. */
function sequence(l: Sample[]): string[] {
  const out: string[] = [];
  for (const s of l) if (s.st && out[out.length - 1] !== s.st) out.push(s.st);
  return out;
}
const videoEnded = (h: PageHandle): Promise<unknown> => h.page.waitForFunction("document.querySelector('#letter video')?.ended === true", undefined, { timeout: 60_000, polling: 100 });
/** The page clock now, and the video's time and duration. */
const times = (h: PageHandle): Promise<{ clock: number; vt: number; dur: number }> =>
  h.page.evaluate("(() => { const v = document.querySelector('#letter video'); return { clock: window.__fx.stage.now(), vt: v.currentTime, dur: v.duration }; })()");

describe("film: when live cannot keep up", () => {
  it("CPU 20x slower: the film ends as the video, on its last frame, with no way back", async () => {
    const h = await open("burn=800000");
    try {
      const cdp = await h.page.context().newCDPSession(h.page);
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: 20 });
      await videoEnded(h);
      await h.page.waitForFunction("window.__fx.film.state() === 'video-final'", undefined, { timeout: 10_000, polling: 50 });
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
      const t = await times(h);
      expect(await h.page.evaluate("document.querySelector('#letter video').style.opacity")).toBe("1");
      expect(Math.abs(t.vt - t.dur)).toBeLessThan(0.05);
      expect(Math.abs(t.clock - t.vt)).toBeLessThan(0.05);
      // video, then (maybe) live, then video-final, never back.
      const seq = sequence(await log(h));
      expect(["video,video-final", "video,live,video-final"]).toContain(seq.join(","));
    } finally {
      await h.close();
    }
  });

  it("a slow live (busy frames): hands back once, at the same moment, and the video plays on to the end", async () => {
    const h = await open("burn=30000000");
    try {
      await videoEnded(h);
      expect(await filmState(h)).toBe("video-final");
      const l = await log(h);
      expect(sequence(l)).toEqual(["video", "live", "video-final"]);
      // The hand-back is no jump in time: the clock stands where live stood, then follows the video from there.
      const lastLive = [...l].reverse().find((s) => s.st === "live")!;
      const firstFinal = l.find((s) => s.st === "video-final")!;
      expect(firstFinal.clock!).toBeGreaterThanOrEqual(lastLive.clock!);
      expect(firstFinal.clock! - lastLive.clock!).toBeLessThan(0.3);
      // The video is shown only after its seek landed: whenever it shows, it is at about the clock.
      for (const s of l.filter((x) => x.st === "video-final" && x.op === "1" && x.paused === false)) expect(Math.abs(s.clock! - s.vt!)).toBeLessThan(0.4);
      expectClockForward(l);
      const t = await times(h);
      expect(Math.abs(t.vt - t.dur)).toBeLessThan(0.05);
    } finally {
      await h.close();
    }
  });
});

describe("film: a tab hidden, a stall, a resize, a parked view", () => {
  it("a tab hidden while the video plays: on return the page clock is the video's time", async () => {
    const h = await open("hold&hide");
    try {
      await sleep(2500);
      const gone = await vt(h);
      expect(gone).toBeGreaterThan(2);
      await h.page.evaluate("window.__hide(false); window.__hold(false)");
      await waitState(h, "live");
      const l = await log(h);
      // The first frames back read the video's time, not the time the tab left (0).
      const back = l.filter((s) => s.ms > l[0]!.ms + 2400 && s.clock !== null);
      expect(back[back.length - 1]!.clock!).toBeGreaterThan(gone - 0.1);
      const first = (await draws(h)).find((x) => x.state === "live")!;
      expect(first.clock).toBeGreaterThan(gone - 0.1);
      expect(Math.abs(first.clock - first.vt!)).toBeLessThanOrEqual(1 / 30);
      expect(Math.abs(first.t - first.clock)).toBeLessThan(1e-6);
    } finally {
      await h.close();
    }
  });

  it("a stalled video: warm-up finishes, live is held back, and takes over from the frozen time when the stall ends", async () => {
    const h = await open("hold");
    try {
      await sleep(800);
      // The stall: the video stops and says it has no data.
      await h.page.evaluate(`(() => { const v = document.querySelector('#letter video'); v.pause(); Object.defineProperty(v, 'readyState', { configurable: true, get: () => 1 }); v.dispatchEvent(new Event('waiting')); })()`);
      const frozen = await vt(h);
      await h.page.evaluate("window.__hold(false)");
      await h.page.waitForFunction(`window.__fx.draws.filter((d) => d.state === 'video').length === ${side.warm.length}`, undefined, { timeout: 20_000, polling: 50 });
      await sleep(1500);
      // Warm-up is done, and live did not take over; the page clock reads the video's frozen time.
      expect(await filmState(h)).toBe("video");
      expect((await draws(h)).filter((x) => x.state !== "video")).toHaveLength(0);
      const t = await times(h);
      expect(t.vt).toBeCloseTo(frozen, 6);
      expect(t.clock).toBeCloseTo(frozen, 6);
      // The stall ends.
      await h.page.evaluate(`(() => { const v = document.querySelector('#letter video'); delete v.readyState; v.dispatchEvent(new Event('playing')); v.play(); })()`);
      await waitState(h, "live");
      const first = (await draws(h)).find((x) => x.state === "live")!;
      expect(first.clock).toBeGreaterThanOrEqual(frozen);
      expect(first.clock - frozen).toBeLessThan(1);
      expect(Math.abs(first.clock - first.vt!)).toBeLessThanOrEqual(1 / 30);
    } finally {
      await h.close();
    }
  });

  it("a video that is slow to arrive (the network): nothing is warmed or drawn behind it, and live takes over once it plays", async () => {
    let open_: () => void = () => undefined;
    videoGate = new Promise<void>((r) => (open_ = r));
    const h = await open();
    try {
      const box = (): Promise<{ x: number; y: number; width: number; height: number }> => h.page.evaluate("(() => { const r = document.querySelector('#letter').getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; })()");
      const clip = await box();
      await sleep(1000);
      const early = await h.page.screenshot({ clip });
      // Well past the time warm-up used to start on its own, with the video still on its way.
      await sleep(3500);
      const late = await h.page.screenshot({ clip });
      expect(await filmState(h)).toBe("video");
      expect(await h.page.evaluate("document.querySelector('#letter video').style.opacity")).toBe("0");
      // The scene drew nothing, and the box shows nothing of it: the same picture at 1 s and at 4.5 s.
      expect(await draws(h)).toHaveLength(0);
      expect(late.equals(early)).toBe(true);
      expect(await h.page.evaluate("window.__fx.stage.now()")).toBe(0);
      videoGate = null;
      open_();
      await waitState(h, "live");
      // Warm-up ran once the video showed.
      expect((await draws(h)).filter((x) => x.state === "video")).toHaveLength(side.warm.length);
      const first = (await draws(h)).find((x) => x.state === "live")!;
      expect(first.vt).toBeGreaterThan(0);
      expect(Math.abs(first.clock - first.vt!)).toBeLessThanOrEqual(1 / 30);
      // The screenshot can see the scene: with live on show, the box is not the blank one.
      await sleep(300);
      expect((await h.page.screenshot({ clip })).equals(early)).toBe(false);
    } finally {
      videoGate = null;
      await h.close();
    }
  });

  it("the window resized mid-run: the video's box is the view's box, filled, with its corners", async () => {
    const h = await open("hold");
    try {
      const box = (): Promise<{ el: number[]; video: number[]; fit: string; radius: string; elRadius: string }> =>
        h.page.evaluate(`(() => {
          const el = document.querySelector('#letter'); const v = el.querySelector('video');
          const r = (e) => { const b = e.getBoundingClientRect(); return [b.x, b.y, b.width, b.height]; };
          return { el: r(el), video: r(v), fit: getComputedStyle(v).objectFit, radius: getComputedStyle(v).borderTopLeftRadius, elRadius: getComputedStyle(el).borderTopLeftRadius };
        })()`);
      for (const size of [{ width: 480, height: 400 }, { width: 300, height: 600 }, { width: 700, height: 500 }]) {
        await h.page.setViewportSize(size);
        await sleep(100);
        const b = await box();
        b.video.forEach((n, i) => expect(n).toBeCloseTo(b.el[i]!, 2));
        expect(b.video[2]! / b.video[3]!).toBeCloseTo(1.6, 2);
        expect(b.fit).toBe("fill");
        expect(b.radius).toBe(b.elRadius);
      }
      // The film still goes live after the resize.
      await h.page.evaluate("window.__hold(false)");
      await waitState(h, "live");
    } finally {
      await h.close();
    }
  });

  it("a view parked two screens away: the video pauses with it, and goes on in step when it is back", async () => {
    const h = await open("hold");
    try {
      await h.page.evaluate("window.scrollTo(0, 5000)");
      await h.page.evaluate("window.__hold(false)");
      await h.page.waitForFunction("document.querySelector('#letter video').paused === true", undefined, { timeout: 10_000, polling: 50 });
      const a = await times(h);
      await sleep(700);
      const b = await times(h);
      // Paused: the video and the clock stand still, and the film has not gone live.
      expect(b.vt).toBeCloseTo(a.vt, 6);
      expect(b.clock).toBeCloseTo(a.clock, 6);
      expect(Math.abs(b.clock - b.vt)).toBeLessThan(0.05);
      expect(await filmState(h)).toBe("video");
      expect((await draws(h)).length).toBe(0);
      await h.page.evaluate("window.scrollTo(0, 0)");
      await waitState(h, "live");
      const first = (await draws(h)).find((x) => x.state === "live")!;
      expect(first.clock).toBeGreaterThanOrEqual(a.vt - 0.01);
      expect(Math.abs(first.clock - first.vt!)).toBeLessThanOrEqual(1 / 30);
    } finally {
      await h.close();
    }
  });
});

describe("film: the film's end, the first live frame, a stalled event", () => {
  it("a slow frame after the take ended live hands nothing back: the video stays hidden and does not start again", async () => {
    const h = await open();
    try {
      await waitState(h, "live");
      // The run reaches its end while live plays on (an idle page after a film).
      await h.page.waitForFunction(`window.__fx.stage.now() >= ${TAKE + 0.5}`, undefined, { timeout: 60_000, polling: 100 });
      expect(await filmState(h)).toBe("live");
      const before = await vt(h);
      // One frame of 250 ms: the watch's spike rule.
      await h.page.evaluate("(() => { const s = performance.now(); while (performance.now() - s < 250); })()");
      await sleep(800);
      expect(await filmState(h)).toBe("live");
      expect(await h.page.evaluate("document.querySelector('#letter video').style.opacity")).toBe("0");
      expect(await h.page.evaluate("document.querySelector('#letter video').paused")).toBe(true);
      // The video did not seek to its end and start again from 0.
      expect(await vt(h)).toBeCloseTo(before, 6);
      expect(await vt(h)).toBeGreaterThan(0.2);
    } finally {
      await h.close();
    }
  });

  it("a view the scheduler parks when warm-up is done: the video stays until live can draw its first frame", async () => {
    const h = await open("hold");
    try {
      await sleep(800);
      // Hold the swap back with a stall until the view is parked.
      await h.page.evaluate(`(() => { const v = document.querySelector('#letter video'); v.pause(); Object.defineProperty(v, 'readyState', { configurable: true, get: () => 1 }); v.dispatchEvent(new Event('waiting')); })()`);
      await h.page.evaluate("window.__hold(false)");
      await h.page.waitForFunction(`window.__fx.draws.filter((d) => d.state === 'video').length === ${side.warm.length}`, undefined, { timeout: 20_000, polling: 50 });
      await h.page.evaluate("window.scrollTo(0, 5000)");
      await sleep(600);
      // The stall ends with the view parked: a swap now would hide the video over a canvas that draws nothing.
      await h.page.evaluate(`(() => { const v = document.querySelector('#letter video'); delete v.readyState; v.dispatchEvent(new Event('playing')); })()`);
      await sleep(1200);
      expect(await filmState(h)).toBe("video");
      expect(await h.page.evaluate("document.querySelector('#letter video').style.opacity")).toBe("1");
      expect((await draws(h)).filter((x) => x.state !== "video")).toHaveLength(0);
      await h.page.evaluate("window.scrollTo(0, 0)");
      await waitState(h, "live");
      const first = (await draws(h)).find((x) => x.state === "live")!;
      expect(Math.abs(first.clock - first.vt!)).toBeLessThanOrEqual(1 / 30);
    } finally {
      await h.close();
    }
  });

  it("a stalled event on a video that keeps playing does not hold live back", async () => {
    const h = await open("hold");
    try {
      // `stalled` is a network event: the video goes on from its buffer. It fires before the swap and again through the warm-up.
      await h.page.evaluate(`(() => { const v = document.querySelector('#letter video'); const fire = () => v.dispatchEvent(new Event('stalled')); fire(); window.__stalledTimer = setInterval(fire, 100); })()`);
      await h.page.evaluate("window.__hold(false)");
      await waitState(h, "live", 20_000);
      const first = (await draws(h)).find((x) => x.state === "live")!;
      expect(first.vt).toBeGreaterThan(0);
      expect(Math.abs(first.clock - first.vt!)).toBeLessThanOrEqual(1 / 30);
    } finally {
      await h.close();
    }
  });
});

describe("film: a resting video lets the loop sleep, and a filmDrew that waits for the run", () => {
  /** Counts the stage's own frame requests (`kitFrame` calls `__stageOriginals.requestAnimationFrame` when it is there): one per loop frame. */
  const COUNT = `(() => { const raf = window.requestAnimationFrame.bind(window); window.__kitFrames = 0; window.__stageOriginals = { requestAnimationFrame: (cb) => { window.__kitFrames++; return raf(cb); } }; })()`;
  const kitFrames = (h: PageHandle): Promise<number> => h.page.evaluate("window.__kitFrames");
  /** The stage's frames over `ms`. */
  async function framesOver(h: PageHandle, ms: number): Promise<number> {
    const a = await kitFrames(h);
    await sleep(ms);
    return (await kitFrames(h)) - a;
  }

  it("a parked view's paused video: the loop sleeps; back in view it wakes, plays on and goes live", async () => {
    const h = await open("hold", [COUNT]);
    try {
      await h.page.evaluate("window.scrollTo(0, 5000)");
      await h.page.evaluate("window.__hold(false)");
      await h.page.waitForFunction("document.querySelector('#letter video')?.paused === true && document.querySelector('#letter video').style.opacity === '1'", undefined, { timeout: 10_000, polling: 50 }).catch(async (e) => {
        throw new Error(JSON.stringify(await h.page.evaluate("(() => { const v = document.querySelector('#letter video'); return { st: window.__fx.film.state(), k: window.__kitFrames, v: v && { p: v.paused, op: v.style.opacity, rs: v.readyState, t: v.currentTime }, y: scrollY }; })()")) + String(e));
      });
      // A frame or two to find the page quiet, then none.
      await sleep(400);
      expect(await framesOver(h, 1000), "frames while the video rests").toBe(0);
      expect(await filmState(h)).toBe("video");
      await h.page.evaluate("window.scrollTo(0, 0)");
      await waitState(h, "live");
      expect(await framesOver(h, 300), "frames once live").toBeGreaterThan(5);
    } finally {
      await h.close();
    }
  });

  it("an ended video (handed back): the loop sleeps; a seeked or playing event wakes it", async () => {
    const h = await open("burn=30000000", [COUNT]);
    try {
      await videoEnded(h);
      expect(await filmState(h)).toBe("video-final");
      await sleep(400);
      expect(await framesOver(h, 1000), "frames after the video ended").toBe(0);
      // The video's own event wakes the stage (it finds the video still ended, and sleeps again).
      await h.page.evaluate("document.querySelector('#letter video').dispatchEvent(new Event('playing'))");
      await sleep(100);
      expect(await kitFrames(h)).toBeGreaterThan(0);
      const woke = await kitFrames(h);
      await sleep(400);
      expect(await framesOver(h, 800), "asleep again").toBe(0);
      expect(await kitFrames(h)).toBeGreaterThan(woke - 1);
    } finally {
      await h.close();
    }
  });

  it("the swap's frame whose run fails to draw does not count as drawn: the video stays over it, and goes in a later frame", async () => {
    const h = await open("failswap&hold");
    try {
      // The frame the video's opacity turns 0, by the fixture's own frame count.
      await h.page.evaluate(`(() => { const v = document.querySelector('#letter video'); window.__hidFrame = null; new MutationObserver(() => { if (v.style.opacity === '0' && window.__hidFrame === null && window.__fx.film.state() === 'live') window.__hidFrame = window.__fx.frame(); }).observe(v, { attributes: true, attributeFilter: ['style'] }); })()`);
      await h.page.evaluate("window.__hold(false)");
      await waitState(h, "live");
      await sleep(200);
      const threw = (await h.page.evaluate("window.__threwFrame")) as number;
      const hid = (await h.page.evaluate("window.__hidFrame")) as number;
      expect(threw).toBeGreaterThan(0);
      expect(hid).toBeGreaterThan(threw);
      // The view drew live after the failed frame, at the video's time.
      const d = (await draws(h)).filter((x) => x.state === "live");
      expect(d.length).toBeGreaterThan(1);
      expect(Math.abs(d[1]!.clock - d[1]!.vt!)).toBeLessThanOrEqual(2 / 30);
    } finally {
      await h.close();
    }
  });
});
