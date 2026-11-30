import { defineConfig } from "vitest/config";
import { poolTestOptions } from "../../tools/scripts/pool-scale.mjs";

export default defineConfig({
  test: poolTestOptions({
    environment: "node",
    include: ["test/real/**/*.test.ts"],
    exclude: ["test/real/repositories/**", "**/node_modules/**"],
    globalSetup: [
      "../../tools/scripts/service-scratch-setup.mjs",
      "test/real/real-setup.ts",
    ],
    setupFiles: [
      "../../tools/scripts/vitest-test-file.mjs",
      "../../tools/scripts/service-scratch-worker.mjs",
    ],
    maxWorkers: 1,
    isolate: false,
  }),
});
