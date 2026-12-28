import type { PageHandle } from "../../src/checks/harness.ts";

/**
 * The stage's test clock, an init script: the page's frame request is queued, and `window.__pump(ms)` runs the queued frames with that
 * timestamp. The stage's live loop then advances by exactly the pumped step, so a live run lands on the same 1/60 s steps a seek replays.
 * `window.__play(s)` pumps `s` seconds of them, and lets the page's events and promises run after each frame, as they do between a screen's frames.
 */
export const PUMP = `(() => {
  let q = new Map(); let id = 0; let at = 0;
  window.requestAnimationFrame = (cb) => { q.set(++id, cb); return id; }; // motion-kit:not-motion
  window.cancelAnimationFrame = (n) => { q.delete(n); };
  window.__pump = (ms) => { window.__now = ms; const run = [...q.values()]; q = new Map(); for (const cb of run) cb(ms); };
  window.__play = async (s) => { for (const end = at + Math.round(s * 60); at < end;) { window.__pump((++at * 1000) / 60); await new Promise((r) => setTimeout(r)); } };
})();`;

/** PUMP, and the page's `performance.now` with it: the time of the last pumped frame. For a page that rests, or that counts time itself. */
export const CLOCK = `${PUMP} window.__now = 0; performance.now = () => window.__now;`; // motion-kit:not-motion

/** Plays the page on, a tenth of a second at a time, until `ready`, an expression in it, holds. Fails after `s` seconds of page time. */
export async function playUntil(h: PageHandle, ready: string, s = 30): Promise<void> {
  for (let t = 0; t < s; t += 0.1) {
    if (await h.page.evaluate<boolean>(`!!(${ready})`)) return;
    await play(h, 0.1);
  }
  throw new Error(`after ${s} s of page time this does not hold: ${ready}`);
}

/** Gives a page opened with PUMP the frames of the next `s` seconds, and nothing else moves its clock: the same page time on every machine. */
export const play = (h: PageHandle, s: number): Promise<void> => h.page.evaluate((x) => (window as unknown as { __play(s: number): Promise<void> }).__play(x), s);
