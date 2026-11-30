import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";

const root = join(import.meta.dirname, "..", "..");

const CONFIGS = [
  "packages/app/vite.config.ts",
  "packages/app/vitest.layout.config.ts",
  "packages/app/vitest.real.config.ts",
  "packages/cli/test/vitest.config.ts",
  "packages/core/vitest.config.ts",
  "packages/describers/claude/test/vitest.config.ts",
  "packages/scanners/typescript/test/vitest.config.ts",
];

const SETUP = "tools/scripts/vitest-test-file.mjs";

async function projectsOf(file) {
  const loaded = await import(pathToFileURL(join(root, file)).href);
  const config = loaded.default;
  const test = config.test ?? {};

  return test.projects === undefined
    ? [{ name: file, setupFiles: test.setupFiles ?? [] }]
    : test.projects.map((project) => ({
        name: `${file}:${project.test.name}`,
        setupFiles: project.test.setupFiles ?? [],
      }));
}

describe("vitest test file setup", () => {
  it("every vitest project sets the test file", async () => {
    const projects = (await Promise.all(CONFIGS.map(projectsOf))).flat();
    const missing = projects
      .filter(({ setupFiles }) => !setupFiles.some((f) => f.endsWith(SETUP)))
      .map(({ name }) => name);

    expect(missing).toEqual([]);
    expect(projects).toHaveLength(11);
  });
});
