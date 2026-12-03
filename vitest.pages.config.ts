import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["test/pages/**/*.test.ts", "bars/**/*.test.ts"],
    passWithNoTests: true,
    environment: "node",
    // The guard: no page test may run past 120 s. A test that sets its own timeout above this
    // overrides the guard.
    testTimeout: 120_000,
    hookTimeout: 120_000,
    // Each page test drives its own headless Chromium with WebGL. With the default worker
    // count (cores - 1) the browsers starve each other: whole runs fail on timeouts while the same
    // pages pass when run alone.
    maxWorkers: 4,
  },
});
