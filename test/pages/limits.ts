// What the page tests may take, so that they stay quick as the kit grows. setup.ts fails a run that goes over, and names what did.
// The times are for 4 workers on 4 cores with no graphics card, where every page is drawn on the processor.

/** s. Each is about a fifth over the slowest one measured, since the same test takes longer beside others. */
export const LIMITS = {
  /** One test. It is waited for alone when it is run again by its name. */
  test: 360,
  /** One file. No other worker can help with it. */
  file: 840,
  /** Every file of one bar, summed: what a new bar may cost each run. */
  bar: 600,
  /** The run, by the wall clock. */
  run: 1800,
} as const;

/** The bars that cost more, and why. "02-letter" is a film of 46 s with 16 shots, and seven checks replay or walk all of it. */
const DEARER: Record<string, number> = { "02-letter": 2300 };

export type FileTime = { name: string; seconds: number; tests: readonly { name: string; seconds: number }[] };

/** One line for each thing over its limit, the slowest first. `run`: how long the whole run took, s, or null for a watch that somebody left open. */
export function tooSlow(files: readonly FileTime[], run: number | null): string[] {
  const over: { what: string; seconds: number; limit: number; cure: string }[] = [];
  const add = (what: string, seconds: number, limit: number, cure: string): void => void (seconds > limit && over.push({ what, seconds, limit, cure }));
  const bars = new Map<string, number>();
  for (const f of files) {
    add(f.name, f.seconds, LIMITS.file, "cut it in two");
    for (const t of f.tests) add(`"${t.name}" in ${f.name}`, t.seconds, LIMITS.test, "test less in one go, or a smaller page");
    const bar = /^bars\/([^/]+)\//.exec(f.name)?.[1];
    if (bar !== undefined) bars.set(bar, (bars.get(bar) ?? 0) + f.seconds);
  }
  for (const [bar, seconds] of bars) add(`all the tests of bar ${bar}`, seconds, DEARER[bar] ?? LIMITS.bar, "run fewer checks more than once, or say in limits.ts why the bar is worth more");
  if (run !== null) add("the run", run, LIMITS.run, "see which files grew");
  return over.sort((a, b) => b.seconds - a.seconds).map((o) => `TOO SLOW: ${o.what} took ${Math.round(o.seconds)} s of ${o.limit} s; ${o.cure}.`);
}

/**
 * How many workers, each with a browser of its own, a machine of `cores` cores gets. A worker and its browser keep about one and a half cores busy.
 * A small machine has nobody beside the tests, and is slower with fewer: measured on 4 cores with no graphics card, 3 workers, which vitest takes there
 * by itself, are a sixth slower than 4. 5 take as long as 4 (302 s and 287 s on every file but the gate's), and each test takes a third longer, nearer to
 * its limit. On a larger one somebody works, so the tests get half the cores: 4 workers for 12.
 * `given`: the cores a job queue on the machine lets this run have (`HEAVY_CORES`).
 */
export function workersFor(cores: number, given = Number(process.env["HEAVY_CORES"])): number {
  const own = Math.max(Math.min(cores, 4), Math.round(cores / 3));
  return given > 0 ? Math.max(1, Math.min(own, Math.round((given * 2) / 3))) : own;
}
