// The order the page tests start in: the longest file first, so that no long file starts last and keeps one worker busy after the others are done.
// vitest does this by itself from its cache of the last run, and a fresh checkout has no cache: it then starts the largest files first, and the file
// size says little about the time.
import path from "node:path";
import { BaseSequencer, type TestSpecification } from "vitest/node";

/**
 * How long each file ran, in seconds: 4 workers, 4 cores, no graphics card. It decides the order only, so round numbers do. The gate's own files are not
 * here: they are the longest, and a file with no time starts first.
 */
export const SECONDS: Record<string, number> = {
  "test/pages/film-hooks.test.ts": 95,
  "test/pages/lens-light.test.ts": 95,
  "test/pages/probe-play.test.ts": 90,
  "test/pages/stage.test.ts": 90,
  "bars/02-letter/film.test.ts": 80,
  "test/pages/lens.test.ts": 70,
  "test/pages/seek.test.ts": 70,
  "test/pages/film-turns.test.ts": 55,
  "test/pages/warm.test.ts": 50,
  "test/pages/idle.test.ts": 45,
  "test/pages/open.test.ts": 45,
  "test/pages/probe.test.ts": 45,
  "test/pages/film.test.ts": 40,
  "test/pages/finish.test.ts": 40,
  "test/pages/embed.test.ts": 30,
  "test/pages/hygiene.test.ts": 30,
  "test/pages/film-measure.test.ts": 20,
  "test/pages/handoff.test.ts": 20,
  "test/pages/scale.test.ts": 20,
  "test/pages/guest.test.ts": 15,
  "test/pages/page.test.ts": 15,
  "test/pages/pending.test.ts": 15,
  "test/pages/slow.test.ts": 15,
  "test/pages/snap.test.ts": 15,
  "test/pages/moments.test.ts": 8,
  "test/pages/solo.test.ts": 7,
  "test/pages/lens-speed.test.ts": 6,
  "test/pages/lens-timer.test.ts": 4,
  "test/pages/edges.test.ts": 2,
  "bars/02-letter/slow.test.ts": 1,
  "test/pages/harness.test.ts": 1,
  "test/pages/reach.test.ts": 1,
  "test/pages/zero-height.test.ts": 1,
};

/** The files in the order they start. A file with no time here starts first: it may be a long one. */
export function longestFirst(files: readonly string[]): string[] {
  const seconds = (f: string): number => SECONDS[f] ?? Infinity;
  // Equal times (two files with none) keep a fixed order. `Infinity - Infinity` is no number, so the times are compared, not subtracted.
  return [...files].sort((a, b) => (seconds(a) === seconds(b) ? (a < b ? -1 : 1) : seconds(a) > seconds(b) ? -1 : 1));
}

export class LongestFirst extends BaseSequencer {
  override async sort(files: TestSpecification[]): Promise<TestSpecification[]> {
    const name = (f: TestSpecification): string => path.relative(this.ctx.config.root, f.moduleId).split(path.sep).join("/");
    const byName = new Map(files.map((f) => [name(f), f]));
    return longestFirst([...byName.keys()]).map((n) => byName.get(n) as TestSpecification);
  }
}
