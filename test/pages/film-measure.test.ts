// The measuring half of two film checks, `film-seam` and `film-stale`, on the fixture's recorded film (film-fixture.ts). The unit tests hold their
// verdicts on written numbers; here the numbers come from a page. The other two, `film-freeze` and `film-handback`, need a window on a screen.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { SEAM_LIMIT, measureSeam, measureStale, seamVerdict, staleVerdict } from "../../src/checks/film.ts";
import { serveFilm } from "./film-fixture.ts";

const film = serveFilm();

/** The number of moments the seam check fails, of two. `frameShift` shows the video that many frames late. */
async function failed(frameShift: number): Promise<number> {
  const seam = await measureSeam(film.url, "take", film.page, [2, 5], { frameShift });
  expect(seam.map((m) => ({ look: m.look, t: m.t, shown: m.shownFrame }))).toEqual([
    { look: "take", t: 2, shown: 60 + frameShift },
    { look: "take", t: 5, shown: 150 + frameShift },
  ]);
  return seamVerdict(seam, SEAM_LIMIT).length;
}

describe("film-seam", () => {
  it("passes the video's own frame against live's at the same time, and fails a video that is two seconds late", async () => {
    // Three times: a measurement that is right only sometimes is a fault of the check.
    for (let i = 0; i < 3; i++) expect(await failed(0)).toBe(0);
    expect(await failed(60)).toBe(2);
  });
});

describe("film-seam", () => {
  it("reads the frame rate from the sidecar: at half the rate, frame 30 is still the picture at 2 s", async () => {
    // The same video under a sidecar that says 15 a second.
    const dir = mkdtempSync(path.join(os.tmpdir(), "seam-rate-"));
    try {
      mkdirSync(path.join(dir, "film"));
      writeFileSync(path.join(dir, "film/take.json"), JSON.stringify({ ...film.side, fps: 15 }));
      const seam = await measureSeam(film.url, "take", path.join(dir, "index.html"), [2]);
      expect(seam.map((m) => m.shownFrame)).toEqual([30]);
      expect(seamVerdict(seam, SEAM_LIMIT)).toEqual([]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("film-stale", () => {
  it("sees the video with the page's own checksum, and with another one no video and live drawing", async () => {
    const seen = await measureStale(film.url, "take");
    expect({ ...seen, messages: seen.messages.length > 0 }).toEqual({ controlShown: true, videoEverShown: false, videoLeft: false, liveDrew: true, messages: true });
    expect(staleVerdict(seen)).toEqual([]);
  });
});
