import { availableParallelism } from "node:os";
import { defineConfig } from "vitest/config";
import { workersFor } from "./test/pages/limits.ts";
import { LongestFirst } from "./test/pages/order.ts";

export default defineConfig({
  test: {
    include: ["test/pages/**/*.test.ts", "bars/**/*.test.ts"],
    passWithNoTests: true,
    environment: "node",
    // Asks once whether there is a graphics card. At the end it says which tests did not run, and fails a run that took too long (limits.ts).
    globalSetup: ["test/pages/setup.ts"],
    sequence: { sequencer: LongestFirst },
    // The guard: no page test may run past 120 s. A test that sets its own timeout above this
    // overrides the guard.
    testTimeout: 120_000,
    hookTimeout: 120_000,
    // `VITEST_MAX_WORKERS` overrides it.
    maxWorkers: workersFor(availableParallelism()),
  },
});
