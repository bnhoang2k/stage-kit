import { describe, expect, it } from "vitest";
import { FILM_VF, KEYFRAME_S, encodeArgs, filmRecord, frameMs, resumeFrame, warmList } from "../../src/cli/film-record.ts";
import { gridSteps } from "../../src/stage/seek.ts";

describe("warmList", () => {
  it("is the times at which the program count first rises", () => {
    const series = [
      { t: 0, programs: 5 },
      { t: 0.5, programs: 5 },
      { t: 1, programs: 7 },
      { t: 1.5, programs: 7 },
      { t: 2, programs: 9 },
    ];
    expect(warmList(series)).toEqual([0, 1, 2]);
  });

  it("has no time for a count that stays flat, and counts a rise over a baseline taken before the first frame", () => {
    expect(warmList([{ t: 0, programs: 4 }, { t: 1, programs: 4 }], 4)).toEqual([]);
    expect(warmList([{ t: 0, programs: 6 }, { t: 1, programs: 6 }], 4)).toEqual([0]);
    expect(warmList([])).toEqual([]);
  });
});

describe("encodeArgs", () => {
  it("av1 uses libsvtav1, the frame rate, yuv420p and a moov atom at the front", () => {
    const a = encodeArgs("av1", 30, "x.mp4");
    expect(a).toContain("libsvtav1");
    expect(a[a.indexOf("-r") + 1]).toBe("30");
    expect(a[a.indexOf("-pix_fmt") + 1]).toBe("yuv420p");
    expect(a).toContain("+faststart");
    expect(a.at(-1)).toBe("x.mp4");
  });

  it.each(["av1", "h264"] as const)("%s puts a keyframe at least every second: -g is the frame rate", (codec) => {
    expect(KEYFRAME_S).toBe(1);
    const a = encodeArgs(codec, 30, "x.mp4");
    expect(a[a.indexOf("-g") + 1]).toBe("30");
    expect(a.indexOf("-g")).toBeLessThan(a.length - 1);
    const b = encodeArgs(codec, 24, "x.mp4");
    expect(b[b.indexOf("-g") + 1]).toBe("24");
  });

  it("h264 uses libx264", () => {
    const a = encodeArgs("h264", 30, "y.mp4");
    expect(a).toContain("libx264");
    expect(a).not.toContain("libsvtav1");
    expect(a.at(-1)).toBe("y.mp4");
  });
});

describe("frame times", () => {
  it("frame k is at k * 100 / 3 ms, unrounded: every third frame is a whole 100 ms and the rest stay off the integer grid", () => {
    expect(frameMs(0)).toBe(0);
    expect(frameMs(3)).toBe(100);
    expect(frameMs(1)).toBeCloseTo(33.3333333, 6);
    expect(Number.isInteger(frameMs(1))).toBe(false);
    expect(frameMs(1379)).toBeCloseTo(45966.6667, 3);
  });

  it.each([20, 30, 60])("at %i frames a second, frame k is at k / fps seconds, on the page's 1/60 s step grid, and every frame of a take is inside it", (fps) => {
    expect(frameMs(fps, fps)).toBe(1000);
    expect(frameMs((46 * fps) - 1, fps)).toBeLessThan(46_000);
    expect(frameMs((46 * fps) - 1, fps)).toBeCloseTo(46_000 - 1000 / fps, 6);
    // `stepTo` goes on from its last step only on a whole step; off the grid every frame would replay from 0.
    for (const k of [1, 2, 7, 1379]) expect(gridSteps(frameMs(k, fps))).toBe((k * 60) / fps);
  });

  it.each([24, 25, 45, 120, 29.97])("--fps %f does not divide 60 and is refused, before anything is written", async (fps) => {
    await expect(filmRecord({ root: "/nowhere", page: "bars/b/index.html", fps })).rejects.toThrow(`film: --fps ${fps} does not divide 60`);
  });

  it("resumes at the first missing frame", () => {
    expect(resumeFrame(new Set([0, 1, 2, 3]))).toBe(4);
    expect(resumeFrame(new Set([0, 1, 3]))).toBe(2);
    expect(resumeFrame(new Set())).toBe(0);
  });
});

describe("colour", () => {
  const after = (a: string[], flag: string): string | undefined => a[a.indexOf(flag) + 1];

  it.each(["av1", "h264"] as const)("%s is tagged BT.709, limited range, in the container", (codec) => {
    const a = encodeArgs(codec, 30, "x.mp4");
    expect(after(a, "-colorspace")).toBe("bt709");
    expect(after(a, "-color_primaries")).toBe("bt709");
    expect(after(a, "-color_trc")).toBe("bt709");
    expect(after(a, "-color_range")).toBe("tv");
  });

  it("each encoder also carries the tags in its bitstream", () => {
    expect(after(encodeArgs("h264", 30, "x.mp4"), "-x264-params")).toBe("colorprim=bt709:transfer=bt709:colormatrix=bt709:range=tv");
    const av1 = after(encodeArgs("av1", 30, "x.mp4"), "-svtav1-params") ?? "";
    for (const part of ["color-primaries=1", "transfer-characteristics=1", "matrix-coefficients=1", "color-range=0"]) expect(av1).toContain(part);
  });

  it("the pictures are converted with the BT.709 matrix in limited range, after the even-size crop", () => {
    expect(FILM_VF).toContain("out_color_matrix=bt709");
    expect(FILM_VF).toContain("out_range=tv");
    expect(FILM_VF).toContain("format=yuv420p");
    expect(FILM_VF.indexOf("crop=")).toBeLessThan(FILM_VF.indexOf("scale="));
  });
});
