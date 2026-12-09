import { configDefaults, defineConfig } from "vitest/config";
import { poolTestOptions } from "../../../tools/scripts/pool-scale.mjs";

const TEST_FILE = "../../tools/scripts/vitest-test-file.mjs";
const REMOVE_TEMP_DIRS = "../../tools/scripts/vitest-remove-temp-dirs.mjs";

const rebuildsTheTree = ["test/archive.test.ts"];

export default defineConfig({
  test: poolTestOptions({
    testTimeout: 30000,
    projects: [
      {
        extends: true,
        test: {
          name: "sensor",
          setupFiles: [TEST_FILE, REMOVE_TEMP_DIRS],
          exclude: [...configDefaults.exclude, ...rebuildsTheTree],
        },
      },
      {
        extends: true,
        test: {
          name: "archive",
          setupFiles: [TEST_FILE, REMOVE_TEMP_DIRS],
          include: rebuildsTheTree,
          sequence: { groupOrder: 1 },
        },
      },
    ],
  }),
});
