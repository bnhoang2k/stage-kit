// Stage.film on the fixture (film.test.ts) once it plays: a hidden tab, a stall, a resize, a parked view, the film's end and a film at rest.
import { describe, expect, it } from "vitest";
import type { PageHandle } from "../../src/checks/harness.ts";
import { TAKE } from "./film-fixture.ts";
import { draws, film, filmState, log, open, sleep, times, videoEnded, vt, waitState } from "./film-rig.ts";
import { PUMP } from "./pump.ts";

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
      await h.page.waitForFunction(`window.__fx.draws.filter((d) => d.state === 'video').length === ${film.side.warm.length}`, undefined, { timeout: 20_000, polling: 50 });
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
    film.videoGate = new Promise<void>((r) => (open_ = r));
    const h = await open();
    try {
      const box = (): Promise<{ x: number; y: number; width: number; height: number }> => h.page.evaluate("(() => { const r = document.querySelector('#letter').getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; })()");
      const clip = await box();
      // Waits for the page's own time since its first frame. The film gives a video 8 s to show a picture, and on a busy machine a screenshot takes a
      // second or more: waits added to the screenshots' time could run past that.
      const at = (seconds: number): Promise<unknown> => h.page.waitForFunction(`window.__log.at(-1).ms - window.__log[0].ms >= ${seconds * 1000}`, undefined, { polling: 50 });
      await at(1);
      const early = await h.page.screenshot({ clip });
      // Well past the time warm-up used to start on its own, with the video still on its way.
      await at(4.5);
      const late = await h.page.screenshot({ clip });
      expect(await filmState(h)).toBe("video");
      expect(await h.page.evaluate("document.querySelector('#letter video').style.opacity")).toBe("0");
      // The scene drew nothing, and the box shows nothing of it: the same picture at 1 s and at 4.5 s.
      expect(await draws(h)).toHaveLength(0);
      expect(late.equals(early)).toBe(true);
      expect(await h.page.evaluate("window.__fx.stage.now()")).toBe(0);
      film.videoGate = null;
      open_();
      await waitState(h, "live");
      // Warm-up ran once the video showed.
      expect((await draws(h)).filter((x) => x.state === "video")).toHaveLength(film.side.warm.length);
      const first = (await draws(h)).find((x) => x.state === "live")!;
      expect(first.vt).toBeGreaterThan(0);
      expect(Math.abs(first.clock - first.vt!)).toBeLessThanOrEqual(1 / 30);
      // The screenshot can see the scene: with live on show, the box is not the blank one.
      await sleep(300);
      expect((await h.page.screenshot({ clip })).equals(early)).toBe(false);
    } finally {
      film.videoGate = null;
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
    // Live must keep up for the whole take, and a slow or busy machine does not: it hands back to the video, as it should, and never gets to the end.
    // So the page's frames are stepped by hand, 1/60 s each, however long the machine takes to draw one.
    const h = await open("", [PUMP]);
    type W = { __pump(ms: number): void; __fx: { film: { state(): string }; stage: { now(): number } } };
    try {
      const at = await h.page.evaluate(async () => {
        const w = window as unknown as W;
        let ms = 0;
        // The video plays on the wall clock, so the frames before the swap wait for it. The limit is a hang guard.
        for (let k = 0; w.__fx.film.state() === "video" && k < 1200; k++) {
          await new Promise((r) => setTimeout(r, 1000 / 60)); // motion-kit:not-motion
          w.__pump((ms += 1000 / 60));
        }
        return { ms, state: w.__fx.film.state() };
      });
      expect(at.state).toBe("live");
      // The run reaches its end while live plays on (an idle page after a film).
      const end = await h.page.evaluate(
        async ({ from, until }) => {
          const w = window as unknown as W;
          let ms = from;
          for (let k = 0; w.__fx.stage.now() < until && w.__fx.film.state() === "live" && k < 1000; k++) {
            w.__pump((ms += 1000 / 60));
            // The page's own events (the video's) get a turn, as between two frames.
            if (k % 10 === 0) await new Promise((r) => setTimeout(r)); // motion-kit:not-motion
          }
          return { ms, clock: w.__fx.stage.now() };
        },
        { from: at.ms, until: TAKE + 0.5 },
      );
      expect(await filmState(h)).toBe("live");
      expect(end.clock).toBeGreaterThanOrEqual(TAKE + 0.5);
      const before = await vt(h);
      // One frame of 250 ms: the watch's spike rule. Then plain ones.
      await h.page.evaluate((ms) => {
        const w = window as unknown as W;
        w.__pump(ms + 250);
        for (let k = 1; k <= 10; k++) w.__pump(ms + 250 + (k * 1000) / 60);
      }, end.ms);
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
      await h.page.waitForFunction(`window.__fx.draws.filter((d) => d.state === 'video').length === ${film.side.warm.length}`, undefined, { timeout: 20_000, polling: 50 });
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
      // The loop runs again, for live or, after a long frame, for the video. How many frames it gets in a given time is the machine's affair.
      const from = await kitFrames(h);
      await h.page.waitForFunction((n) => (window as unknown as { __kitFrames: number }).__kitFrames > n, from + 5, { timeout: 10_000, polling: 25 });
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
      for (const event of ["playing", "seeked"]) {
        const asleep = await kitFrames(h);
        await h.page.evaluate((name) => document.querySelector("#letter video")!.dispatchEvent(new Event(name)), event);
        await h.page.waitForFunction((n) => (window as unknown as { __kitFrames: number }).__kitFrames > n, asleep, { timeout: 5_000, polling: 20 }).catch(() => undefined);
        expect(await kitFrames(h), `frames after a ${event} event`).toBeGreaterThan(asleep);
        await sleep(400);
        expect(await framesOver(h, 800), "asleep again").toBe(0);
      }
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
