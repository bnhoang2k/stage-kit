// @vitest-environment jsdom
// The film run with the frames handed to it by the test. Its start limit: a video that shows no picture ends the film after 8 s of frames on screen.
// Its first live frames: how long the frame of the swap took says nothing of live, a long one after it does.
// A video is not played here: the DOM's media calls are stand-ins.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPageClock } from "../../src/clock/page-clock.ts";
import { createFilmRun } from "../../src/stage/film-run.ts";
import type { FilmHost, FilmRun } from "../../src/stage/film-run.ts";

const host: FilmHost = {
  clock: createPageClock(),
  live: true,
  view: () => null,
  others: () => false,
  pendingDone: () => true,
  frame: () => false,
  run: () => null,
  runAt: () => null,
  pinRun: () => undefined,
  redraw: () => undefined,
  wake: () => undefined,
  log: () => undefined,
};

let run: FilmRun;
let now: number;
/** `n` frames of `real` seconds each. */
const frames = (n: number, real: number, spanned = false): void => {
  for (let i = 0; i < n; i++) run.tick((now += real * 1000), real, spanned);
};

beforeEach(() => {
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => undefined);
  vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(() => undefined);
  // The sidecar never arrives, so no picture is ever shown.
  vi.stubGlobal("fetch", () => new Promise(() => undefined));
  now = 0;
  run = createFilmRun(document.body.appendChild(document.createElement("div")), { sources: [{ src: "a.mp4", type: "video/mp4" }], sidecar: "a.json", code: "c" }, host);
});
afterEach(() => {
  run.dispose();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("the film's start limit", () => {
  it("ends a film with no picture after 8 s of frames", () => {
    frames(1, 0.016);
    frames(79, 0.1);
    expect(run.state()).toBe("video");
    frames(2, 0.1);
    expect(run.state()).toBe("off");
  });

  it("counts no time in which the tab was hidden", () => {
    frames(10, 0.1);
    // The frame back spans the hidden tab: 60 s.
    frames(1, 60, true);
    frames(10, 0.1);
    expect(run.state()).toBe("video");
    frames(62, 0.1);
    expect(run.state()).toBe("off");
  });

  it("counts from the film's first frame, not from the stage's last one before it", () => {
    frames(1, 30);
    frames(10, 0.1);
    expect(run.state()).toBe("video");
  });
});

describe("the frames after the swap", () => {
  /** A film whose video shows a picture and whose scene is ready, just gone live. */
  async function live(): Promise<void> {
    run.dispose();
    vi.stubGlobal("fetch", () => Promise.resolve({ ok: true, json: () => Promise.resolve({ take: 8, warm: [], code: "c" }) }));
    vi.spyOn(HTMLMediaElement.prototype, "readyState", "get").mockReturnValue(4);
    run = createFilmRun(document.body.appendChild(document.createElement("div")), { sources: [{ src: "a.mp4", type: "video/mp4" }], sidecar: "a.json", code: "c" }, { ...host, view: () => ({ ready: true, mode: "update" }), frame: () => true });
    await vi.waitFor(() => {
      frames(1, 0.016);
      expect(run.state()).toBe("live");
    });
  }

  it("a long swap is not held against live: its length comes with the first live frame", async () => {
    await live();
    frames(1, 0.3);
    frames(120, 0.016);
    expect(run.state()).toBe("live");
  });

  it("a long frame after that one hands back to the video for good", async () => {
    await live();
    frames(1, 0.016);
    frames(1, 0.3);
    expect(run.state()).toBe("video-final");
    frames(120, 0.016);
    expect(run.state()).toBe("video-final");
  });
});
