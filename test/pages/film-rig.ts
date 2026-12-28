// The film fixture's page, for the film tests: how a test opens it, waits for its states and reads what it did. A file that imports this serves the page.
import { expect } from "vitest";
import { openPage } from "../../src/checks/harness.ts";
import type { PageHandle } from "../../src/checks/harness.ts";
import { serveFilm } from "./film-fixture.ts";

export const film = serveFilm();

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

export type Sample = { ms: number; st: string | null; clock: number | null; vt: number | null; op: string | null; paused: boolean | null };
type Draw = { t: number; clock: number; vt: number | null; state: string; frame: number };

export async function open(query = "", init: string[] = []): Promise<PageHandle> {
  const h = await openPage(`${film.url}${query ? "?" + query : ""}`, { viewport: { width: 480, height: 400 }, initScripts: [GATE, ...init] });
  await h.page.waitForFunction("window.__fx !== undefined || window.__stage !== undefined || window.__threw !== undefined", undefined, { timeout: 15_000, polling: 50 }).catch(() => undefined);
  return h;
}
export const filmState = (h: PageHandle): Promise<string> => h.page.evaluate("window.__fx.film.state()");
export const draws = (h: PageHandle): Promise<Draw[]> => h.page.evaluate("window.__fx.draws");
export const log = (h: PageHandle): Promise<Sample[]> => h.page.evaluate("window.__log");
/**
 * Waits until the film has been in the state `want`, by its frames' log. A long frame just after the swap hands back to the video, as it should on a
 * machine that cannot keep up, so live may be over within two frames: a look at the state now can miss it. A test that needs live to last says so itself.
 * On a timeout the error says where the film stood: the last frames, the video and the scene's draws.
 */
export async function waitState(h: PageHandle, want: string, timeout = 20_000): Promise<void> {
  try {
    await h.page.waitForFunction(`window.__log.some((s) => s.st === ${JSON.stringify(want)})`, undefined, { timeout, polling: 25 });
  } catch (e) {
    const where = await h.page
      .evaluate(`(() => { const v = document.querySelector('#letter video'); return { state: window.__fx.film.state(), draws: window.__fx.draws.length, video: v && { t: v.currentTime, ready: v.readyState, paused: v.paused, ended: v.ended, net: v.networkState, err: v.error && v.error.message }, last: window.__log.slice(-3) }; })()`)
      .catch(() => "the page is gone");
    throw new Error(`the film never reached ${want}: ${JSON.stringify(where)}\n${String(e)}`);
  }
}
export const hasVideo = (h: PageHandle): Promise<boolean> => h.page.evaluate("document.querySelector('#letter video') !== null");
export const vt = (h: PageHandle): Promise<number> => h.page.evaluate("document.querySelector('#letter video').currentTime");
/**
 * How far the clock may step back when the video takes over from live, s. The video is sent to live's time, and Chromium keeps a video's time in whole
 * microseconds: it drops what is over at once, and one microsecond more when the seek lands.
 */
const SEEK_DROP = 2e-6;
/** The clock never goes back, and is never ahead of the time since the first frame (a jump to a wrong time would put it there). */
export function expectClockForward(l: Sample[], slack = 0.2): void {
  const k = l.filter((s) => s.clock !== null);
  for (let i = 0; i < k.length; i++) {
    if (i > 0) expect(k[i]!.clock!).toBeGreaterThanOrEqual(k[i - 1]!.clock! - SEEK_DROP - 1e-9);
    expect(k[i]!.clock!).toBeLessThanOrEqual((k[i]!.ms - l[0]!.ms) / 1000 + slack);
  }
}
export const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** The film's states over the samples, in order, with repeats folded: a run that swapped once each way reads video, live, video-final. */
export function sequence(l: Sample[]): string[] {
  const out: string[] = [];
  for (const s of l) if (s.st && out[out.length - 1] !== s.st) out.push(s.st);
  return out;
}
export const videoEnded = (h: PageHandle): Promise<unknown> => h.page.waitForFunction("document.querySelector('#letter video')?.ended === true", undefined, { timeout: 60_000, polling: 100 });
/** The page clock now, and the video's time and duration. */
export const times = (h: PageHandle): Promise<{ clock: number; vt: number; dur: number }> =>
  h.page.evaluate("(() => { const v = document.querySelector('#letter video'); return { clock: window.__fx.stage.now(), vt: v.currentTime, dur: v.duration }; })()");
