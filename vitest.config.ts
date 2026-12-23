import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["test/unit/**/*.test.ts", "test/unit/**/*.test.tsx", "private/**/*.test.ts"],
    environment: "node",
    passWithNoTests: true,
  },
});
