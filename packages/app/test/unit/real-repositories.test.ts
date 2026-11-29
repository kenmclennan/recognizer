import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  filesIn,
  REPOSITORIES,
  repositoryFiles,
  TYPESCRIPT_GITIGNORE,
} from "../real/real-repositories";

const REPO = join(__dirname, "../../../..");

const EXTENSIONS: Record<string, string[]> = {
  python: [".py"],
  typescript: [".ts"],
  kotlin: [".kt"],
  csharp: [".cs"],
  rust: [".rs"],
};

describe("the tiny repositories of the real-plugin run", () => {
  it("has_a_small_repository_for_every_scanner_unit", () => {
    const units = JSON.parse(
      readFileSync(join(REPO, "tools/packaging/units.json"), "utf8"),
    ) as { units: { unit: string }[] };

    const languages = units.units
      .map(({ unit }) => unit)
      .filter((unit) => unit.startsWith("scan-"))
      .map((unit) => unit.slice("scan-".length))
      .sort();

    expect(languages).toHaveLength(5);

    for (const language of languages) {
      const files = filesIn(join(REPOSITORIES, language));

      expect(files.length, `${language} has files`).toBeGreaterThan(0);
      expect(files.length, `${language} file count`).toBeLessThanOrEqual(5);
      expect(
        files.some((path) =>
          (EXTENSIONS[language] ?? []).some((extension) =>
            path.endsWith(extension),
          ),
        ),
        `${language} has a source file`,
      ).toBe(true);
      expect(Object.keys(repositoryFiles(language as "python"))).toEqual(files);
    }
  });
});

describe("the typescript fixture's ignore file", () => {
  it("the_typescript_fixture_gitignore_ignores_the_cache_and_the_node_modules_symlink", () => {
    expect(TYPESCRIPT_GITIGNORE).toBe(".recognizer/cache/\nnode_modules\n");
  });
});
