import { describe, expect, it } from "vitest";
import { FixtureTree, RealTree, WORKED_EXAMPLE } from "./fixture-tree.js";
import { RepositoryIdsAreValueObjects } from "./repository-ids-are-value-objects.js";

const PORT = "packages/core/src/domain/run/scan.port.ts";
const USE_CASE =
  "packages/core/src/application/run/plan-work/plan-work.use-case.ts";

describe("roots, repositories, commits, heads and shas are value objects", () => {
  it("reports the worked example's raw-string root and commit", () => {
    expect(
      new RepositoryIdsAreValueObjects(
        new FixtureTree(WORKED_EXAMPLE).root,
      ).violations(),
    ).toEqual([
      "packages/core/src/domain/history/commit.value-object.ts: shorten commit: string",
      "packages/core/src/domain/run/folder-name.ts: ScanRepository.load root: string",
    ]);
  });

  it("reports string parameters and fields named for a repository id, nullable and listed ones included", () => {
    const root = new FixtureTree({
      [PORT]: [
        "export interface Scan {",
        "  status(repository: string): Promise<void>;",
        "  readonly headCommit: string | null;",
        "}",
        "export type Marker = { record: { baseSha?: string | undefined } };",
        "",
      ].join("\n"),
      [USE_CASE]: [
        "export class PlanWorkUseCase {",
        "  constructor(readonly root: string) {}",
        "  private seen: string[] = [];",
        "  plannedWork(roots: string[], head_commit: string[]): void {}",
        "}",
        "",
      ].join("\n"),
    }).root;

    expect(new RepositoryIdsAreValueObjects(root).violations()).toEqual([
      `${USE_CASE}: PlanWorkUseCase.constructor root: string`,
      `${USE_CASE}: PlanWorkUseCase.plannedWork head_commit: string[]`,
      `${PORT}: Marker.record baseSha: string | undefined`,
      `${PORT}: Scan headCommit: string | null`,
      `${PORT}: Scan.status repository: string`,
    ]);
  });

  it("reports nothing for value-object ids, other names, other types and files outside core", () => {
    const root = new FixtureTree({
      [PORT]: [
        "export interface Scan {",
        "  status(repository: RepositoryRoot): Promise<void>;",
        "  readonly commit: CommitId | null;",
        "  readonly label: string;",
        "  readonly rootless: string;",
        "  readonly count: number | string;",
        "}",
        "",
      ].join("\n"),
      "packages/cli/src/serve/service.ts":
        "export function status(root: string): void {}\n",
    }).root;

    expect(new RepositoryIdsAreValueObjects(root).violations()).toEqual([]);
  });

  it("the real tree matches its baseline", () => {
    expect(
      new RealTree().comparison("repository-ids-are-value-objects", (root) =>
        new RepositoryIdsAreValueObjects(root).violations(),
      ),
    ).toEqual({ unlisted: [], stale: [] });
  });
});
