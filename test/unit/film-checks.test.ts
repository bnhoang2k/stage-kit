import { describe, expect, it } from "vitest";
import {
  FREEZE_LIMIT_MS,
  MIN_LIVE_PICTURES,
  MIN_VIDEO_PICTURES,
  SEAM_LIMIT,
  freezeVerdict,
  handbackVerdict,
  pictureCounts,
  seamVerdict,
  shownGaps,
  shownSequence,
  staleVerdict,
  videoSkips,
  worstTenthMean,
} from "../../src/checks/film.ts";
import type { FreezeObs, Gap, Sample, SeamMeasurement, Tick, VideoFrame } from "../../src/checks/film.ts";
import { CHECKS, OPT_IN_CHECKS } from "../../src/checks/gate.ts";
import { speedVerdict } from "../../src/checks/lens-speed.ts";

// The pass/fail rule of each film check, on recorded fixtures. The browser parts only measure; see src/checks/film.ts.

describe("the film checks are opt-in", () => {
  it("the default list has none of them and the opt-in list has all four", () => {
    const film = ["film-seam", "film-freeze", "film-handback", "film-stale"];
    expect(CHECKS.map((c) => c.name).filter((n) => film.includes(n))).toEqual([]);
    // The one opt-in check that is no film check is last (test/unit/lens-speed.test.ts).
    expect(OPT_IN_CHECKS.map((c) => c.name)).toEqual([...film, "lens-speed"]);
  });
});

describe("worstTenthMean", () => {
  it("is the mean difference over the worst tenth of the pixels, on a 0..255 scale", () => {
    // 100 pixels: 90 identical, 10 differing by 30 in every channel (a summed difference of 90): the worst tenth is those 10, 90 / 3 = 30.
    const hist = new Array<number>(766).fill(0);
    hist[0] = 90;
    hist[90] = 10;
    expect(worstTenthMean(hist)).toBeCloseTo(30, 10);
  });

  it("counts a part of the last bin, and ignores the pixels below the worst tenth", () => {
    // 200 pixels: 20 are the worst tenth. 5 at 60 (sum 180) and 100 at 30 (sum 90): the tenth is 5 at 60 and 15 of the 100 at 30: (5*60 + 15*30) / 20 = 37.5.
    const hist = new Array<number>(766).fill(0);
    hist[180] = 5;
    hist[90] = 100;
    hist[0] = 95;
    expect(worstTenthMean(hist)).toBeCloseTo(37.5, 10);
  });

  it("is 0 for identical pictures, and no number for none", () => {
    const hist = new Array<number>(766).fill(0);
    hist[0] = 1000;
    expect(worstTenthMean(hist)).toBe(0);
    expect(worstTenthMean(new Array<number>(766).fill(0))).toBeNaN();
  });
});

describe("seamVerdict", () => {
  const m = (t: number, worstTenth: number, shown = 0): SeamMeasurement => ({ look: "take", t, wantedFrame: Math.round(t * 30), shownFrame: Math.round(t * 30) + shown, worstTenth, offset: [0, 0, 0] });

  it("passes a run whose every moment is at or under the limit (the ten recorded numbers sit under it)", () => {
    const recorded = [5.76, 11.59, 5.59, 6.08, 6.07, 5.76, 12.93, 5.67, 8.31, 6.08].map((x, i) => m([2, 16.5, 24, 30, 40][i % 5] as number, x));
    expect(seamVerdict(recorded, SEAM_LIMIT)).toEqual([]);
    expect(seamVerdict([m(24, SEAM_LIMIT)], SEAM_LIMIT)).toEqual([]);
  });

  it("the limit is the measured worst (12.934) plus a quarter", () => {
    expect(SEAM_LIMIT).toBeCloseTo(12.934 * 1.25, 1);
  });

  it("fails a moment over the limit and names the look, the moment and the number", () => {
    const f = seamVerdict([m(2, 5), m(24, 32.08)], SEAM_LIMIT);
    expect(f).toHaveLength(1);
    expect(f[0]).toMatch(/^film-seam: take at 24 s: .*32\.08 of 255.*limit 16\.17/);
  });

  it("fails a measure whose video frame was not the frame asked for, whatever the difference", () => {
    const f = seamVerdict([m(24, 0, 1)], SEAM_LIMIT);
    expect(f[0]).toMatch(/showed video frame 721, not frame 720/);
    expect(seamVerdict([{ ...m(24, 0), shownFrame: -1 }], SEAM_LIMIT)).toHaveLength(1);
  });
});

describe("shownGaps and freezeVerdict", () => {
  // A video frame is [callback time, shown, presented frames so far, media time s, dropped, total]; a tick is [time, what shows].
  const vfr = (t: number, pf: number, m = pf / 30, shown = 1): VideoFrame => [t, shown, pf, m, 0, pf];
  // A 30 fps video: a frame every 33.33 ms, every one presented.
  const video = (n: number, t0: number, step = 1000 / 30): VideoFrame[] => Array.from({ length: n }, (_, i) => vfr(t0 + i * step, i + 1));
  const live = (n: number, t0: number, step = 16.7, code = 2): Tick[] => Array.from({ length: n }, (_, i) => [t0 + i * step, code]);
  /** A run that saw what it should: enough pictures, no off, a first picture at once. */
  const ok = (over: Partial<FreezeObs> = {}): FreezeObs => ({ gaps: [], skips: [], pictures: { video: 30, live: 2000 }, offAt: null, firstPictureMs: 300, takeMs: 46_000, ...over });

  it("a steady video then a steady live pass, the swap included", () => {
    const vf = video(90, 1000);
    const ticks = live(120, 1000 + 89 * (1000 / 30) + 17);
    const gaps = shownGaps(ticks, vf);
    expect(gaps.length).toBe(90 - 1 + 120);
    expect(Math.max(...gaps.map((g) => g.gap))).toBeLessThan(40);
    expect(gaps.some((g) => g.phase === "swap to live")).toBe(true);
    expect(freezeVerdict(ok({ gaps }))).toEqual([]);
  });

  it("callbacks the page saw late are no gap when the video presented its frames through the wait", () => {
    // 200 ms between callbacks (a busy main thread) with 6 frames presented in them: 33 ms a frame.
    expect(shownGaps([], [vfr(1000, 10), vfr(1200, 16)])[0]?.gap).toBeCloseTo(33.33, 1);
    // 2 s between callbacks with 60 frames presented.
    expect(shownGaps([], [vfr(1000, 10), vfr(3000, 70)])[0]?.gap).toBeCloseTo(33.33, 1);
  });

  it("a video that presented one frame in 250 ms, or none, is a gap of 250 ms", () => {
    expect(shownGaps([], [vfr(1000, 10), vfr(1250, 11)])[0]?.gap).toBe(250);
    const gaps = shownGaps([], [vfr(1000, 10), vfr(1250, 10)]);
    expect(gaps[0]?.gap).toBe(250);
    expect(freezeVerdict(ok({ gaps }))).toHaveLength(1);
  });

  it("a video that shows every third frame is a gap of 100 ms a frame: at the limit passes, over it fails", () => {
    expect(freezeVerdict(ok({ gaps: shownGaps([], [vfr(1000, 10), vfr(1300, 13)]) }))).toEqual([]);
    expect(freezeVerdict(ok({ gaps: shownGaps([], [vfr(1000, 10), vfr(1330, 13)]) }))).toHaveLength(1);
  });

  it("a live frame of 150 ms fails, and the line names the phase and the time", () => {
    const f = freezeVerdict(ok({ gaps: shownGaps([[1000, 2], [1016, 2], [1166, 2], [1182, 2]], []) }));
    expect(f).toHaveLength(1);
    expect(f[0]).toMatch(/^film-freeze: 1 gap over 100 ms .*150 ms at 0\.17 s of the film \(live\)/);
  });

  it("a gap during the swap itself counts, and one of exactly the limit does not", () => {
    expect(freezeVerdict(ok({ gaps: shownGaps([[1033 + 120, 2]], [vfr(1000, 1), vfr(1033, 2)]) }))[0]).toMatch(/\(swap to live\)/);
    expect(freezeVerdict(ok({ gaps: [{ at: 5, gap: FREEZE_LIMIT_MS, phase: "live" }] }))).toEqual([]);
  });

  it("a gap during the hand-back counts too", () => {
    expect(freezeVerdict(ok({ gaps: shownGaps([[1000, 2], [1016, 2]], [vfr(1250, 5)]) }))[0]).toMatch(/\(hand-back\)/);
  });

  it("video frames while the video is hidden are not pictures shown", () => {
    expect(shownGaps([], [vfr(1000, 1), vfr(1033, 2), vfr(3000, 60, 2, 0), vfr(3033, 61, 2.03, 0)])).toHaveLength(1);
  });

  it("a picture that stands still to the end of the take is a last gap, from the last picture to the take's end", () => {
    // A video that froze at 40 s and stays showing: its last callback at 40 s, the take ends at 46 s.
    const gaps = shownGaps([], [vfr(0, 1), vfr(33, 2), vfr(40_000, 1200, 40)], 46_000);
    const last = gaps[gaps.length - 1] as Gap;
    expect(last).toMatchObject({ phase: "end", at: 46_000 });
    expect(last.gap).toBeCloseTo(46_000 - 40_000, 0);
    expect(freezeVerdict(ok({ gaps }))[0]).toMatch(/gaps? over 100 ms.*\(end\)/);
    // A film that ran to its end leaves no last gap (the last picture is past the end), and one 80 ms short passes.
    expect(shownGaps([[46_100, 2]], [vfr(0, 1)], 46_000).map((g) => g.phase)).toEqual(["swap to live"]);
    const near = shownGaps([], [vfr(0, 1), vfr(45_920, 1378)], 46_000);
    expect(near.pop()).toMatchObject({ phase: "end" });
    expect(freezeVerdict(ok({ gaps: [{ at: 46_000, gap: 80, phase: "end" }] }))).toEqual([]);
  });

  it("live pictures after the film went off (the video removed) count as live pictures", () => {
    const gaps = shownGaps([[1000, 3], [1016, 3], [1300, 3]], []);
    expect(gaps.map((g) => g.phase)).toEqual(["live", "live"]);
    expect(freezeVerdict(ok({ gaps }))[0]).toMatch(/\(live\)/);
  });

  it("a film that went off before the take's end fails, naming when; an off at the end is the film's end", () => {
    expect(freezeVerdict(ok({ offAt: 12_340 }))[0]).toMatch(/the film went off at 12\.34 s of the film/);
    expect(freezeVerdict(ok({ offAt: 46_000 }))).toEqual([]);
  });

  it("a run that measured too little fails: too few video pictures, or too few live ones once it went live (boundary: the minimum passes)", () => {
    expect(freezeVerdict(ok({ pictures: { video: MIN_VIDEO_PICTURES - 1, live: 2000 } }))[0]).toMatch(/video showed 14 pictures \(at least 15 are needed\)/);
    expect(freezeVerdict(ok({ pictures: { video: MIN_VIDEO_PICTURES, live: MIN_LIVE_PICTURES } }))).toEqual([]);
    expect(freezeVerdict(ok({ pictures: { video: 30, live: MIN_LIVE_PICTURES - 1 } }))[0]).toMatch(/live showed 19 pictures \(at least 20 are needed\)/);
    // Never went live (no live picture): only the video count is asked of it; a run with nothing at all fails.
    expect(freezeVerdict(ok({ pictures: { video: 30, live: 0 } }))).toEqual([]);
    expect(freezeVerdict(ok({ pictures: { video: 0, live: 0 } }))).toHaveLength(1);
  });

  it("the first picture must come within a second of the load (boundary: 1000 ms passes)", () => {
    expect(freezeVerdict(ok({ firstPictureMs: 1000 }))).toEqual([]);
    expect(freezeVerdict(ok({ firstPictureMs: 1001 }))[0]).toMatch(/first picture came 1\.00 s after the load/);
  });

  it("pictureCounts: the video's presented frames while it showed, and the live frames (the video gone included)", () => {
    expect(pictureCounts([[5000, 2], [5016, 3], [5033, 1]], [vfr(0, 1), vfr(300, 10), vfr(400, 13), vfr(3000, 60, 2, 0)])).toEqual({ video: 13, live: 2 });
    expect(pictureCounts([], [])).toEqual({ video: 0, live: 0 });
  });
});

describe("videoSkips and the skipped-frames rule", () => {
  const vfr = (t: number, pf: number, m: number, shown = 1): VideoFrame => [t, shown, pf, m, 0, pf];
  const obs = (skips: { at: number; skipped: number }[]): FreezeObs => ({ gaps: [], skips, pictures: { video: 30, live: 2000 }, offAt: null, firstPictureMs: 300, takeMs: 46_000 });

  it("a callback delayed by a busy main thread skips nothing: the video presented every frame its time passed", () => {
    // 600 ms between callbacks, 18 frames of media time, 18 presented.
    expect(videoSkips([], [vfr(1000, 10, 10 / 30), vfr(1600, 28, 28 / 30)], 30)).toEqual([]);
  });

  it("counts the frames the video's time passed and it did not present", () => {
    // 0.5 s of media time (15 frames) with 5 presented: 10 skipped, at 0.6 s from the first picture.
    expect(videoSkips([], [vfr(1000, 4, 0.267), vfr(1600, 9, 0.767)], 30)).toEqual([{ at: 600, skipped: 10 }]);
  });

  it("boundary: 2 skipped frames pass the rule and 3 fail it", () => {
    const two = videoSkips([], [vfr(0, 1, 0), vfr(133, 3, 4 / 30)], 30);
    const three = videoSkips([], [vfr(0, 1, 0), vfr(133, 2, 4 / 30)], 30);
    expect(two).toEqual([{ at: 133, skipped: 2 }]);
    expect(three).toEqual([{ at: 133, skipped: 3 }]);
    expect(freezeVerdict(obs(two))).toEqual([]);
    expect(freezeVerdict(obs(three))[0]).toMatch(/the video skipped 3 or more frames \(100 ms or more\) in 1 place; the worst is 3 frames at 0\.13 s/);
  });

  it("does not compare two callbacks that a live stretch or a seek parts", () => {
    // Video, live for 8 s, then the video again from a seek to 9.6 s: no frames are skipped there.
    expect(videoSkips([[2000, 2], [9000, 2]], [vfr(1000, 50, 1.8), vfr(9500, 51, 9.6)], 30)).toEqual([]);
    // A media time that goes back is not compared either.
    expect(videoSkips([], [vfr(1000, 50, 5), vfr(1500, 51, 2)], 30)).toEqual([]);
  });
});

describe("handbackVerdict", () => {
  // [ms, shown (1 video, 0 down, -1 removed), paused, time, ended]
  const s = (ms: number, shown: number, time: number, ended = 0): Sample => [ms, shown, shown === 1 ? 0 : 1, time, ended];
  const take = 46;
  const good: Sample[] = [s(0, 0, 0), s(100, 1, 0.1), s(4000, 1, 4), s(4100, 0, 4.1), s(5000, 0, 4.1), s(5300, 1, 5.2), s(40000, 1, 44), s(46000, 1, 46, 1)];
  const run = (samples: Sample[]) => handbackVerdict({ samples, take, slowedAt: 4200, rate: 6 });

  it("passes video, live, video, once, finishing on the video at its end", () => {
    expect(shownSequence(good)).toEqual(["video", "live", "video"]);
    expect(run(good)).toEqual([]);
  });

  it("fails a page that never went live (nothing to hand back), and says so", () => {
    expect(run([s(0, 0, 0), s(100, 1, 0.1), s(46000, 1, 46, 1)])[0]).toMatch(/never went live/);
  });

  it("fails a page that stayed live under the slow processor", () => {
    expect(run([s(0, 0, 0), s(100, 1, 0.1), s(4100, 0, 4.1), s(60000, 0, 4.1)])[0]).toMatch(/did not hand back .* 6x slower/);
  });

  it("fails a second swap back to live", () => {
    const again = [...good.slice(0, 6), s(6000, 0, 5.5), s(7000, 1, 7)];
    expect(run(again)[0]).toMatch(/more than once: video -> live -> video -> live -> video/);
  });

  it("fails a video that stops before the take's end", () => {
    expect(run([...good.slice(0, 6), s(9000, 1, 9.0, 0)])[0]).toMatch(/did not play on to its end \(it stood at 9\.00 s of 46 s\)/);
  });

  it("fails a film that ends live after a hand-back (a second swap)", () => {
    expect(run([...good.slice(0, 6), s(6000, 0, 6)])[0]).toMatch(/more than once/);
  });

  it("fails a film that went off (the video removed) and one whose video never showed", () => {
    expect(run([s(0, 0, 0), s(100, 1, 0.1), s(200, -1, 0)])[0]).toMatch(/went off/);
    expect(run([s(0, 0, 0), s(100, 0, 0)])[0]).toMatch(/never showed/);
  });
});

describe("staleVerdict", () => {
  const ok = { controlShown: true, videoEverShown: false, videoLeft: false, liveDrew: true, messages: ["stage-kit: film off: the video is stale: it was recorded from other take code than this build's"] };

  it("passes a stale page that shows no video, draws live and says why, beside a control that showed its video", () => {
    expect(staleVerdict(ok)).toEqual([]);
  });

  it("fails when the control never showed a video: a page with no film would pass otherwise", () => {
    expect(staleVerdict({ ...ok, controlShown: false })[0]).toMatch(/unchanged film never showed/);
  });

  it("fails a stale film that showed its video, or left one playing", () => {
    expect(staleVerdict({ ...ok, videoEverShown: true })[0]).toMatch(/showed its video/);
    expect(staleVerdict({ ...ok, videoLeft: true })[0]).toMatch(/left a video playing/);
  });

  it("fails a stale page that draws nothing live, and one that says nothing about it", () => {
    expect(staleVerdict({ ...ok, liveDrew: false })[0]).toMatch(/drew nothing live/);
    expect(staleVerdict({ ...ok, messages: [] })[0]).toMatch(/no console message says the film is off as stale/);
    expect(staleVerdict({ ...ok, messages: ["stage-kit: film off: ?headless"] })).toHaveLength(1);
  });
});

// A comparison with NaN is false, so a rule written the wrong way round lets a value nobody measured pass.
describe("a value that is no number", () => {
  const freeze: FreezeObs = { gaps: [{ at: 10, gap: 20, phase: "video" }], skips: [{ at: 10, skipped: 1 }], pictures: { video: 30, live: 2000 }, offAt: 46_000, firstPictureMs: 300, takeMs: 46_000 };
  const seam: SeamMeasurement = { look: "take", t: 2, wantedFrame: 60, shownFrame: 60, worstTenth: 5, offset: [0, 0, 0] };

  /** Each copy of `value` with one of its numbers made NaN, by the path to that number. */
  function broken<T>(value: T, at = ""): [string, T][] {
    if (typeof value === "number") return [[at, NaN as T]];
    if (typeof value !== "object" || value === null) return [];
    return Object.entries(value).flatMap(([k, v]) => broken(v, `${at}.${k}`).map(([path, x]): [string, T] => [path, (Array.isArray(value) ? value.map((y, i) => (String(i) === k ? x : y)) : { ...value, [k]: x }) as T]));
  }
  /** Where something is on a line of text, not what is judged. */
  const placed = (path: string): boolean => /\.(?:at|t|offset\.\d)$/.test(path);

  it("fails film-freeze, film-seam and lens-speed, whichever number it is", () => {
    expect([freezeVerdict(freeze), seamVerdict([seam], SEAM_LIMIT), speedVerdict([{ at: "x", ms: 1 }], 4)]).toEqual([[], [], []]);
    const passed = [
      ...broken(freeze).filter(([, o]) => freezeVerdict(o).length === 0),
      ...broken(seam).filter(([, m]) => seamVerdict([m], SEAM_LIMIT).length === 0),
      ...broken({ at: "x", ms: 1 }).filter(([, t]) => speedVerdict([t], 4).length === 0),
    ];
    expect(passed.map(([path]) => path).filter((p) => !placed(p))).toEqual([]);
    expect(broken(freeze).map(([path]) => path)).toContain(".pictures.live");
  });

  it("fails film-seam when no moment was measured", () => {
    expect(seamVerdict([], SEAM_LIMIT)).toEqual(["film-seam: no moment was measured"]);
  });
});
