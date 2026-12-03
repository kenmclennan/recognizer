import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { makeTempDir } from "../../../../tools/scripts/temp-dirs.mjs";
import {
  type Baseline,
  type Comparison,
  compareWithBaseline,
  readBaseline,
} from "./baseline.js";

export const REPOSITORY = fileURLToPath(
  new URL("../../../../", import.meta.url),
);

export function writeTree(files: Record<string, string>): string {
  const root = makeTempDir("architecture-");

  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }

  return root;
}

export function realTreeComparison(
  slug: string,
  rule: (repositoryRoot: string) => string[],
): Comparison {
  return compareWithBaseline(rule(REPOSITORY), baselineOf(slug));
}

export function baselineOf(slug: string): Baseline {
  return readBaseline(
    join(REPOSITORY, "packages/core/test/architecture", `${slug}-baseline.txt`),
  );
}

export const WORKED_EXAMPLE: Record<string, string> = {
  "packages/core/src/domain/history/commit.value-object.ts": [
    "export class Commit {",
    "  readonly id: string;",
    "  label: string;",
    "}",
    "export const FULL = /^[0-9a-f]{40}$/;",
    "export const SOURCE_HASH = /^[0-9a-f]{64}$/;",
    "export const SHORT = /^[0-9a-f]{7,40}$/;",
    "export const LONG = /^[0-9a-f]{41,64}$/;",
    "export function shorten(commit: string): string {",
    "  return commit.slice(0, 7);",
    "}",
    "",
  ].join("\n"),
  "packages/core/src/domain/folder-name.ts": [
    'export const FOLDER = ".recognizer/cache";',
    "export const NAME = /^[a-z0-9][a-z0-9_-]*$/;",
    "export const now = (): number => Date.now();",
    "",
  ].join("\n"),
  "packages/core/src/domain/run/folder-name.ts": [
    "export interface ScanRepository {",
    "  load(root: string): Promise<string>;",
    "  save(scan: Scan): Promise<void>;",
    "}",
    "export interface Scan {",
    "  readonly id: number;",
    "}",
    "export const stamp = (): Date => new Date();",
    "",
  ].join("\n"),
  "packages/core/src/application/history/list-branches/list-branches.port.ts":
    "export interface ListBranches {\n  run(): unknown;\n}\n",
  "packages/core/src/application/history/list-branches/list-branches.use-case.ts":
    [
      'import type { ListBranches } from "./list-branches.port.js";',
      'import { ReadLogUseCase } from "../read-log/read-log.use-case.js";',
      'import { ClockService } from "../services/clock.service.js";',
      "export class ListBranchesUseCase implements ListBranches {",
      "  run() {",
      '    return JSON.parse("[]");',
      "  }",
      "}",
      "",
    ].join("\n"),
  "packages/core/src/application/history/read-log/read-log.use-case.ts":
    "export class ReadLogUseCase {}\n",
  "packages/core/src/application/history/internal/pick.ts":
    "export const pick = (xs: string[]) => xs[0];\n",
  "packages/core/src/application/history/services/clock.service.ts":
    "export class ClockService {}\n",
  "packages/core/src/application/history/services/stamp.service.ts":
    "export class Stamp {}\n",
  "packages/core/src/application/services/retry.ts": "export class Retry {}\n",
  "packages/cli/src/adapters/git/git-adapter.ts": [
    "export class GitAdapter {",
    "  at(r: string) {",
    "    return r;",
    "  }",
    "}",
    "",
  ].join("\n"),
  "packages/cli/src/adapters/filesystem/files-adapter.ts":
    "export class FilesAdapter {}\n",
  "packages/cli/src/wire.ts": [
    'import { GitAdapter } from "./adapters/git/git-adapter.js";',
    "export const make = (given?: GitAdapter) => given ?? new GitAdapter();",
    'export const file = (given?: string) => given ?? new GitAdapter().at("x");',
    "",
  ].join("\n"),
  "packages/app/src/main.ts": "export const x = 1;\n",
};
