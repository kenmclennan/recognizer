import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DomainFieldsAndIds } from "./domain-fields-and-ids.js";
import { FixtureTree, RealTree, WORKED_EXAMPLE } from "./fixture-tree.js";

const DOMAIN = "packages/core/src/domain";

describe("domain fields are readonly and ids are not raw strings", () => {
  it("reports the worked example's mutable field and raw-string ids", () => {
    expect(
      new DomainFieldsAndIds(new FixtureTree(WORKED_EXAMPLE).root).violations(),
    ).toEqual([
      `${DOMAIN}/history/commit.value-object.ts: Commit.label is not readonly`,
      `${DOMAIN}/history/commit.value-object.ts: shorten(commit: string)`,
      `${DOMAIN}/run/folder-name.ts: load(root: string)`,
    ]);
  });

  it("reports mutable interface and type-alias fields and ids in constructors and arrows", () => {
    const root = new FixtureTree({
      [`${DOMAIN}/run/scan.entity.ts`]: [
        "export interface Scan { id: number }",
        "export type Plan = { steps: number };",
        "export class Run { constructor(sensor: string) {} }",
        "export const open = (path: string) => path;",
        "",
      ].join("\n"),
    }).root;

    expect(new DomainFieldsAndIds(root).violations()).toEqual([
      `${DOMAIN}/run/scan.entity.ts: Plan.steps is not readonly`,
      `${DOMAIN}/run/scan.entity.ts: Scan.id is not readonly`,
      `${DOMAIN}/run/scan.entity.ts: constructor(sensor: string)`,
      `${DOMAIN}/run/scan.entity.ts: open(path: string)`,
    ]);
  });

  it("reports nothing for readonly fields, method signatures, nested types and typed ids", () => {
    const path = `${DOMAIN}/history/commit.value-object.ts`;
    const root = new FixtureTree({
      [path]: [
        "export class Commit { readonly id: CommitId; }",
        "export interface Log { readonly size: number; read(commit: CommitId): void; }",
        "export type Range = { readonly from: CommitId } | { kind: string };",
        "export const label = (name: string, options: { path: string }) => name;",
        "",
      ].join("\n"),
    }).root;

    expect(existsSync(join(root, path))).toBe(true);
    expect(new DomainFieldsAndIds(root).violations()).toEqual([]);
  });

  it("the real tree matches its baseline", () => {
    expect(
      new RealTree().comparison("domain-fields-and-ids", (root) =>
        new DomainFieldsAndIds(root).violations(),
      ),
    ).toEqual({ unlisted: [], stale: [] });
  });
});
