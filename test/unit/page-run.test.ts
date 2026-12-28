// What a whole run of the page tests says and in what order it goes (test/pages/setup.ts, order.ts), and what it may take (limits.ts).
import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { type FileTime, LIMITS, tooSlow, workersFor } from "../pages/limits.ts";
import { notRunLine } from "../pages/not-run.ts";
import { SECONDS, longestFirst } from "../pages/order.ts";

describe("the line at the end of a page-test run", () => {
  it("counts the tests that did not run under the reason each one gave, the largest group first", () => {
    const line = notRunLine([
      { name: "a", why: "the videos are not here" },
      { name: "b", why: "no graphics card" },
      { name: "c", why: "no graphics card" },
    ]);
    expect(line).toBe("NOT RUN: 3 tests. 2 (no graphics card), 1 (the videos are not here).");
  });

  it("names a test that gave no reason, so no skip is silent", () => {
    expect(notRunLine([{ name: "lens > sharp", why: undefined }])).toBe('NOT RUN: 1 test. 1 (no reason given: "lens > sharp").');
  });

  it("says nothing when every test ran", () => {
    expect(notRunLine([])).toBeNull();
  });
});

describe("the time limits of a page-test run", () => {
  const file = (name: string, seconds: number, test = 1): FileTime => ({ name, seconds, tests: [{ name: "t", seconds: test }] });

  it("says nothing of a run inside them", () => {
    expect(tooSlow([file("test/pages/a.test.ts", LIMITS.file, LIMITS.test), file("bars/new/gate.test.ts", LIMITS.bar)], LIMITS.run)).toEqual([]);
  });

  it("names the file, the test, the bar and the run that went over", () => {
    expect(tooSlow([file("test/pages/a.test.ts", LIMITS.file + 1, LIMITS.test + 1)], LIMITS.run + 1).map((l) => l.split(" took ")[0])).toEqual(["TOO SLOW: the run", "TOO SLOW: test/pages/a.test.ts", 'TOO SLOW: "t" in test/pages/a.test.ts']);
    // No file of the bar is over, and all of them are.
    const half = LIMITS.bar / 2 + 1;
    expect(tooSlow([file("bars/new/gate.test.ts", half), file("bars/new/film.test.ts", half)], 1)).toEqual([expect.stringMatching(/^TOO SLOW: all the tests of bar new took 602 s of 600 s/)]);
  });

  it("a watch may stay open as long as it likes, and its tests may not", () => {
    expect(tooSlow([file("test/pages/a.test.ts", 1)], null)).toEqual([]);
    expect(tooSlow([file("test/pages/a.test.ts", LIMITS.file + 1)], null)).toHaveLength(1);
  });

  it("a machine gets a worker for each core up to 4, and more only when they keep to half its cores", () => {
    expect([1, 2, 4, 6, 8, 12, 24].map((cores) => workersFor(cores, NaN))).toEqual([1, 2, 4, 4, 4, 4, 8]);
  });

  it("a queue that gives the run fewer cores gets fewer workers, and never more", () => {
    expect([1, 3, 6, 12, 100].map((given) => workersFor(24, given))).toEqual([1, 2, 4, 8, 8]);
  });
});

describe("the order of the page tests", () => {
  it("starts a file with no known time first, then the longest, whatever order it was given", () => {
    const [long, short] = Object.keys(SECONDS).sort((a, b) => SECONDS[b]! - SECONDS[a]!).filter((_, i, all) => i === 0 || i === all.length - 1) as [string, string];
    for (const given of [[short, "new.test.ts", long], [long, short, "new.test.ts"]]) expect(longestFirst(given)).toEqual(["new.test.ts", long, short]);
  });

  it("names only files that are there: a renamed file would start as an unknown one", () => {
    expect(Object.keys(SECONDS).filter((f) => !existsSync(new URL(`../../${f}`, import.meta.url)))).toEqual([]);
  });
});
