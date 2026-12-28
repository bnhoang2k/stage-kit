// Stage.film on a fixture: an 8 s run whose video `stage-kit film` recorded (film-fixture.ts), then played in the page. Here the hand-over to live, the
// runs with no video, and a live that cannot keep up. What disturbs a film once it plays is in film-turns.test.ts.
import { describe, expect, it } from "vitest";
import type { PageHandle } from "../../src/checks/harness.ts";
import { TAKE } from "./film-fixture.ts";
import { draws, expectClockForward, film, filmState, hasVideo, log, open, sequence, sleep, times, videoEnded, waitState } from "./film-rig.ts";

describe("film: the fixture", () => {
  it("the recorded film has the warm list the test reads", () => {
    expect(film.side.take).toBe(TAKE);
    expect(film.side.warm.length).toBe(2);
    expect(film.side.warm[0]).toBe(0);
    expect(film.side.warm[1]).toBeGreaterThan(1.4);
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
      expect(video.map((x) => x.t)).toHaveLength(film.side.warm.length);
      video.forEach((x, i) => expect(x.t).toBeCloseTo(film.side.warm[i]!, 9));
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
