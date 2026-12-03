/**
 * The stage's test clock, an init script: the page's frame request is queued, and `window.__pump(ms)` runs the queued frames with that
 * timestamp. The stage's live loop then advances by exactly the pumped step, so a live run lands on the same 1/60 s steps a seek replays.
 */
export const PUMP = `(() => {
  let q = new Map(); let id = 0;
  window.requestAnimationFrame = (cb) => { q.set(++id, cb); return id; }; // motion-kit:not-motion
  window.cancelAnimationFrame = (n) => { q.delete(n); };
  window.__pump = (ms) => { const run = [...q.values()]; q = new Map(); for (const cb of run) cb(ms); };
})();`;
