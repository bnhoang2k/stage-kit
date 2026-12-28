// Runs once around the page tests. Before them it asks the browser whether WebGL can draw on a graphics card here, so no test opens a page only to learn
// that it cannot. After them it fails the run when something in it took too long (limits.ts), and prints how many tests did not run, and why (not-run.ts):
// the last lines of the run, whatever reporter it has.
import path from "node:path";
import type { TestModule, TestProject } from "vitest/node";
import { openPage } from "../../src/checks/harness.ts";
import { cardOf } from "./card.ts";
import { type FileTime, tooSlow } from "./limits.ts";
import { notRunLine, skippedIn } from "./not-run.ts";

declare module "vitest" {
  export interface ProvidedContext {
    /** The graphics card, or null: WebGL draws in software. */
    card: string | null;
  }
}

const timesOf = (root: string, m: TestModule): FileTime => ({
  name: path.relative(root, m.moduleId).split(path.sep).join("/"),
  seconds: m.diagnostic().duration / 1000,
  tests: [...m.children.allTests()].map((t) => ({ name: t.fullName, seconds: (t.diagnostic()?.duration ?? 0) / 1000 })),
});

export default async function setup(project: TestProject): Promise<() => void> {
  const from = Date.now();
  const h = await openPage("about:blank", { hardwareGl: true });
  try {
    project.provide("card", await cardOf(h));
  } finally {
    await h.close();
  }
  return () => {
    const modules = project.vitest.state.getTestModules();
    const slow = tooSlow(modules.map((m) => timesOf(project.config.root, m)), project.vitest.config.watch ? null : (Date.now() - from) / 1000);
    for (const line of slow) console.error(line);
    if (slow.length > 0) process.exitCode = 1;
    const line = notRunLine(skippedIn(modules, project.vitest.config.testNamePattern !== undefined));
    if (line !== null) console.log(line);
  };
}
