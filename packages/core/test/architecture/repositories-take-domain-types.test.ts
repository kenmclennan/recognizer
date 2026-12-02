import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  realTreeComparison,
  WORKED_EXAMPLE,
  writeTree,
} from "./fixture-tree.js";
import { repositoriesTakeDomainTypes } from "./repositories-take-domain-types.js";

const PATH = "packages/core/src/domain/run/scan.repository.ts";

describe("repository interfaces take and return domain types", () => {
  it("reports the worked example's raw-string parameter and return", () => {
    expect(repositoriesTakeDomainTypes(writeTree(WORKED_EXAMPLE))).toEqual([
      "packages/core/src/domain/run/folder-name.ts: ScanRepository.load returns Promise<string>",
      "packages/core/src/domain/run/folder-name.ts: ScanRepository.load takes root: string",
    ]);
  });

  it("reports string lists, function-typed properties and absent-or-string returns", () => {
    const root = writeTree({
      [PATH]: [
        "export interface ScanRepository {",
        "  list(paths: string[]): Promise<string | undefined>;",
        "  name: (scan: Scan) => string | null;",
        "}",
        "",
      ].join("\n"),
    });

    expect(repositoriesTakeDomainTypes(root)).toEqual([
      `${PATH}: ScanRepository.list returns Promise<string or undefined>`,
      `${PATH}: ScanRepository.list takes paths: string[]`,
      `${PATH}: ScanRepository.name returns string or null`,
    ]);
  });

  it("reports nothing for domain types and for interfaces that are not repositories", () => {
    const root = writeTree({
      [PATH]: [
        "export interface ScanRepository {",
        "  load(root: RepositoryRoot): Promise<Scan>;",
        "  save(scan: Scan): Promise<void>;",
        "  labels(): Promise<string[]>;",
        "}",
        "export interface Notes { name(text: string): string }",
        "",
      ].join("\n"),
    });

    expect(existsSync(join(root, PATH))).toBe(true);
    expect(repositoriesTakeDomainTypes(root)).toEqual([]);
  });

  it("the real tree matches its baseline", () => {
    expect(
      realTreeComparison(
        "repositories-take-domain-types",
        repositoriesTakeDomainTypes,
      ),
    ).toEqual({ unlisted: [], stale: [] });
  });
});
