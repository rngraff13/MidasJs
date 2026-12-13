import { defineConfig } from "vitest/config";
import root from "../../vitest.config.js";

// `npm run perf` (compare with the baseline) and `npm run perf:baseline` (record it).
// Uses the root config's Midas plugin and aliases, with only the *.perf.ts files.
export default defineConfig(({ mode }) => ({
  plugins: root.plugins,
  resolve: root.resolve,
  test: {
    include: ["benchmarks/performance/**/*.perf.ts"],
    environment: "jsdom",
    testTimeout: 600_000,
    env: { MIDAS_PERF_RECORD: mode === "baseline" ? "1" : "" },
  },
}));
