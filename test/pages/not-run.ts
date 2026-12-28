// The last line of a page-test run (setup.ts prints it): how many tests did not run, and why. The default reporter prints a count beside a file's name and no reason, so a
// run on a machine with no graphics card reads as a whole one.
import type { TestModule } from "vitest/node";

/** Every test that was skipped, with the reason it gave. A run of named tests only (`-t`) skips the rest by name: those are not in the list. */
export function skippedIn(modules: readonly TestModule[], named: boolean): { name: string; why: string | undefined }[] {
  const out: { name: string; why: string | undefined }[] = [];
  for (const m of modules)
    for (const t of m.children.allTests("skipped")) {
      const r = t.result();
      const why = r.state === "skipped" ? r.note : undefined;
      if (why !== undefined || !named) out.push({ name: t.fullName, why });
    }
  return out;
}

/** One line: the count, then each reason with its own count. A test that gives no reason is named. Null when every test ran. */
export function notRunLine(skipped: readonly { name: string; why: string | undefined }[]): string | null {
  if (skipped.length === 0) return null;
  const reasons = new Map<string, number>();
  for (const s of skipped) {
    const why = s.why ?? `no reason given: "${s.name}"`;
    reasons.set(why, (reasons.get(why) ?? 0) + 1);
  }
  const parts = [...reasons].sort((a, b) => b[1] - a[1]).map(([why, n]) => `${n} (${why})`);
  return `NOT RUN: ${skipped.length} ${skipped.length === 1 ? "test" : "tests"}. ${parts.join(", ")}.`;
}
