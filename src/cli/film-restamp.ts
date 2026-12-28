import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { SEAM_LIMIT, measureSeam, seamVerdict } from "../checks/film.js";
import type { SeamMeasurement } from "../checks/film.js";
import { filmCodeOf } from "../film/code.js";
import { FILM_TAKE } from "../film/recording.js";
import type { FilmSidecar } from "../film/sidecar.js";
import { barOf, warmTimes } from "./film-record.js";

/** The moments a restamp compares, seconds: one a second over the take. The seam check's five say whether a swap jumps; a claim that the whole film still holds needs the whole film. */
export const restampMoments = (take: number): number[] => Array.from({ length: Math.max(1, Math.floor(take)) }, (_, i) => i + 0.5).filter((t) => t < take);

export type RestampOpts = { root: string; page: string; look?: string };
/** The two parts that open a browser, so a test can stand in for them. */
export type RestampParts = {
  measure(page: string, look: string, moments: number[]): Promise<SeamMeasurement[]>;
  warm(look: string, side: FilmSidecar): Promise<number[]>;
};
export type RestampResult = { ok: boolean; fresh: boolean; worst: number; moments: number; failures: string[] };

/**
 * For a film whose code changed and whose picture did not: compares the page as it draws now with the recorded video, one moment a second, and only when
 * every one is inside the seam check's limit writes the new checksum and a fresh warm list into the sidecar. The videos and the commit they were recorded
 * at stay as they are. A picture that moved writes nothing: re-record it (`stage-kit film`).
 */
export async function filmRestamp(opts: RestampOpts, parts?: RestampParts): Promise<RestampResult> {
  const { bar, dir, rel } = barOf(opts.root, opts.page);
  const look = opts.look || "take";
  const film = path.join(dir, "film");
  const file = path.join(film, `${look}.json`);
  if (!existsSync(file)) throw new Error(`film: ${file} does not exist, so there is no recording to check; record it first`);
  const side = JSON.parse(readFileSync(file, "utf8")) as FilmSidecar;
  const code = filmCodeOf(path.resolve(opts.root), bar);
  if (side.code === code) return { ok: true, fresh: true, worst: 0, moments: 0, failures: [] };
  for (const codec of ["av1", "h264"]) {
    const v = path.join(film, `${look}.${codec}.mp4`);
    if (!existsSync(v)) throw new Error(`film: ${v} is not on this machine (videos are not in git), so there is nothing to compare; re-record it`);
  }
  const { measure, warm } = parts ?? browserParts(opts.root, rel);
  const ms = await measure(path.join(path.resolve(opts.root), rel), look, restampMoments(side.take ?? FILM_TAKE));
  const worst = Math.max(0, ...ms.map((m) => m.worstTenth));
  const failures = ms.length === 0 ? ["film: no moment was measured"] : seamVerdict(ms, SEAM_LIMIT);
  if (failures.length > 0) return { ok: false, fresh: false, worst, moments: ms.length, failures };
  const next: FilmSidecar = { ...side, code, warm: await warm(look, side) };
  // The page may have been edited while the browser ran: the checksum must be of the code that was compared.
  if (filmCodeOf(path.resolve(opts.root), bar) !== code) throw new Error("film: the take's code changed while it was being compared; run it again");
  writeFileSync(file + ".part", JSON.stringify(next) + "\n");
  renameSync(file + ".part", file);
  return { ok: true, fresh: false, worst, moments: ms.length, failures: [] };
}

function browserParts(root: string, rel: string): RestampParts {
  return {
    async measure(pageFile, look, moments) {
      const { serve } = await import("../checks/serve.js");
      const server = await serve(path.resolve(root));
      try {
        return await measureSeam(`${server.url}/${rel}`, look, pageFile, moments);
      } finally {
        await server.close();
      }
    },
    warm: (look, side) => warmTimes({ root, page: rel, look, fps: side.fps, take: side.take }),
  };
}
