import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  realTreeComparison,
  WORKED_EXAMPLE,
  writeTree,
} from "./fixture-tree.js";
import {
  repositoriesTakeDomainTypes,
  repositoriesTakeTypedValues,
} from "./repositories-take-domain-types.js";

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

describe("repository interfaces take and return typed values", () => {
  it("reports nothing in the worked example, whose repository uses strings and domain types", () => {
    expect(repositoriesTakeTypedValues(writeTree(WORKED_EXAMPLE))).toEqual([]);
  });

  it("reports unknown, any, object and Record parameters and returns, also inside promises, lists and unions", () => {
    const root = writeTree({
      [PATH]: [
        "export interface ScanRepository {",
        "  load(): unknown;",
        "  read(): Promise<Record<string, unknown> | null>;",
        "  store(all: Record<string, Scan>, rest: readonly object[]): void;",
        "  raw: (value: any) => Array<unknown>;",
        "  merged(): { ok: true } & Record<string, unknown>;",
        "}",
        "",
      ].join("\n"),
    });

    expect(repositoriesTakeTypedValues(root)).toEqual([
      `${PATH}: ScanRepository.load returns unknown`,
      `${PATH}: ScanRepository.merged returns { ok: true } & Record<string, unknown>`,
      `${PATH}: ScanRepository.raw returns Array<unknown>`,
      `${PATH}: ScanRepository.raw takes value: any`,
      `${PATH}: ScanRepository.read returns Promise<Record<string, unknown> or null>`,
      `${PATH}: ScanRepository.store takes all: Record<string, Scan>`,
      `${PATH}: ScanRepository.store takes rest: readonly object[]`,
    ]);
  });

  it("reports repositories in the CLI, the app and the structure sensor too", () => {
    const root = writeTree({
      "packages/cli/src/adapters/store.ts":
        "export interface StoreRepository { load(): unknown }\n",
      "packages/app/src/store.ts":
        "export interface StoreRepository { load(): unknown }\n",
      "packages/sensor-structure/src/store.ts":
        "export interface StoreRepository { load(): unknown }\n",
    });

    expect(repositoriesTakeTypedValues(root)).toEqual([
      "packages/app/src/store.ts: StoreRepository.load returns unknown",
      "packages/cli/src/adapters/store.ts: StoreRepository.load returns unknown",
      "packages/sensor-structure/src/store.ts: StoreRepository.load returns unknown",
    ]);
  });

  it("reports nothing for domain types, strings, inline shapes and interfaces that are not repositories", () => {
    const root = writeTree({
      [PATH]: [
        "export interface ScanRepository {",
        "  load(root: RepositoryRoot): Promise<Scan | null>;",
        "  file(location: ScanLocation, options: { validate: boolean }): Scan;",
        "  labels(): Promise<string[]>;",
        "}",
        "export interface Notes { read(): Record<string, unknown> }",
        "",
      ].join("\n"),
    });

    expect(repositoriesTakeTypedValues(root)).toEqual([]);
  });

  it("the real tree matches its baseline", () => {
    expect(
      realTreeComparison(
        "repositories-take-domain-types-untyped",
        repositoriesTakeTypedValues,
      ),
    ).toEqual({ unlisted: [], stale: [] });
  });
});
