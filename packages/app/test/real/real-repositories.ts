import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

export const REPOSITORIES = join(__dirname, "repositories");

export const LANGUAGES = [
  "python",
  "typescript",
  "kotlin",
  "csharp",
  "rust",
] as const;

export type Language = (typeof LANGUAGES)[number];

export function filesIn(folder: string): string[] {
  return readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(folder, join(entry.parentPath, entry.name)))
    .sort();
}

export function repositoryFiles(language: Language): Record<string, string> {
  const folder = join(REPOSITORIES, language);

  return Object.fromEntries(
    filesIn(folder)
      .filter((path) => statSync(join(folder, path)).isFile())
      .map((path) => [path, readFileSync(join(folder, path), "utf8")]),
  );
}

export const TYPESCRIPT_GITIGNORE = ".recognizer/cache/\nnode_modules\n";
