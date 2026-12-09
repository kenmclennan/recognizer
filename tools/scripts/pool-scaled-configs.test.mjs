import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { findViolations } from "./pool-scaled-configs.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

const scaled = `import { defineConfig } from "vitest/config";
import { poolTestOptions } from "../../tools/scripts/pool-scale.mjs";

export default defineConfig({ test: poolTestOptions({}) });
`;

function configFiles(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);

    if (entry.isDirectory()) {
      return ["node_modules", "dist", "target", ".venv"].includes(entry.name)
        ? []
        : configFiles(path);
    }

    return ["vitest.config.ts", "vite.config.ts"].includes(entry.name)
      ? [path]
      : [];
  });
}

describe("findViolations", () => {
  it("names a config that does not use poolTestOptions and not one that does", () => {
    const violations = findViolations({
      configs: [
        { file: "a/vitest.config.ts", source: scaled },
        {
          file: "b/vitest.config.ts",
          source:
            'import { defineConfig } from "vitest/config";\nexport default defineConfig({ test: { testTimeout: 30000 } });\n',
        },
      ],
    });

    expect(violations).toEqual([
      "b/vitest.config.ts does not import and call poolTestOptions",
    ]);
  });

  it("names a config that imports poolTestOptions but never calls it", () => {
    expect(
      findViolations({
        configs: [
          {
            file: "c/vite.config.ts",
            source: scaled.replace("poolTestOptions({})", "{}"),
          },
        ],
      }),
    ).toHaveLength(1);
  });

  it("real repository has no vitest config outside poolTestOptions", () => {
    const configs = configFiles(join(root, "packages")).map((path) => ({
      file: relative(root, path),
      source: readFileSync(path, "utf8"),
    }));

    expect(configs.length).toBeGreaterThanOrEqual(6);
    expect(findViolations({ configs })).toEqual([]);
  });
});
