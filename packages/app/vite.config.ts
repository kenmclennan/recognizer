import { fileURLToPath } from "node:url";
import { configDefaults, defineConfig } from "vitest/config";
import { poolTestOptions } from "../../tools/scripts/pool-scale.mjs";

const layout = [
  "test/unit/layout-worker-build.test.ts",
  "test/unit/lightcycle-shaped-graph.test.ts",
];

const real = ["test/real/**"];

const endToEndService = [
  "test/end-to-end/app-root-shared-disposal.test.ts",
  "test/end-to-end/app-root-timing.test.ts",
  "test/end-to-end/packaged-service-run.test.ts",
  "test/end-to-end/serve-after-stop.test.ts",
];

const endToEnd = [
  "test/end-to-end/**/*.test.ts",
  "test/unit/*-look.test.ts",
  "test/unit/scan-panel-look-root-*.test.ts",
  "test/look-root.test.ts",
];

const unitInclude = [
  "test/**/*.test.ts",
  "scripts/**/*.test.mjs",
  "../../tools/scripts/**/*.test.mjs",
  "../../tools/validation/corpus/*.test.mjs",
];

export default defineConfig({
  clearScreen: false,
  server: { port: 1420, strictPort: true },
  build: {
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL("index.html", import.meta.url)),
      },
    },
  },
  test: {
    ...poolTestOptions({}),
    environment: "node",
    globalSetup: [
      "test/require-builds-setup.mjs",
      "test/look-browser-setup.mjs",
    ],
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          setupFiles: [
            "../../tools/scripts/vitest-test-file.mjs",
            "../../tools/scripts/vitest-remove-temp-dirs.mjs",
            "../../tools/scripts/vitest-sigterm-snapshot.mjs",
          ],
          include: unitInclude,
          exclude: [...configDefaults.exclude, ...layout, ...endToEnd, ...real],
        },
      },
      {
        extends: true,
        test: {
          name: "e2e",
          setupFiles: [
            "../../tools/scripts/vitest-test-file.mjs",
            "../../tools/scripts/vitest-remove-temp-dirs.mjs",
            "../../tools/scripts/vitest-sigterm-snapshot.mjs",
          ],
          include: endToEnd,
          exclude: [...configDefaults.exclude, ...layout, ...endToEndService],
        },
      },
      {
        extends: true,
        test: {
          name: "e2e-service",
          sequence: { groupOrder: 2 },
          isolate: false,
          maxWorkers: 1,
          globalSetup: ["../../tools/scripts/service-scratch-setup.mjs"],
          setupFiles: [
            "../../tools/scripts/vitest-test-file.mjs",
            "../../tools/scripts/service-scratch-worker.mjs",
            "../../tools/scripts/vitest-sigterm-snapshot.mjs",
          ],
          include: endToEndService,
        },
      },
    ],
  },
});
