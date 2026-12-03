import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FixtureTree, RealTree, WORKED_EXAMPLE } from "./fixture-tree.js";
import { NoModuleFunctions } from "./no-module-functions.js";
import { SENSOR_STRUCTURE } from "./source-tree.js";

describe("no module-level functions, exported or not", () => {
  it("reports the worked example's module-level functions", () => {
    expect(
      new NoModuleFunctions(new FixtureTree(WORKED_EXAMPLE).root).violations(),
    ).toEqual([
      "packages/cli/src/wire.ts: file",
      "packages/cli/src/wire.ts: make",
      "packages/core/src/application/history/internal/pick.ts: pick",
      "packages/core/src/domain/folder-name.ts: now",
      "packages/core/src/domain/history/commit.value-object.ts: shorten",
      "packages/core/src/domain/run/folder-name.ts: stamp",
    ]);
  });

  it("reports unexported helpers beside exported functions", () => {
    const root = new FixtureTree({
      "packages/cli/src/adapters/plugins/key-owners-adapter.ts": [
        "function only<T>(xs: T[]): T | undefined {",
        "  return xs[0];",
        "}",
        "const keyEntryOf = (key: string) => ({ key });",
        "const wrapped = (function () {});",
        "export async function load() {}",
        "export const pick = function () {};",
        "export default function () {}",
        "",
      ].join("\n"),
    }).root;

    expect(new NoModuleFunctions(root).violations()).toEqual([
      "packages/cli/src/adapters/plugins/key-owners-adapter.ts: default",
      "packages/cli/src/adapters/plugins/key-owners-adapter.ts: keyEntryOf",
      "packages/cli/src/adapters/plugins/key-owners-adapter.ts: load",
      "packages/cli/src/adapters/plugins/key-owners-adapter.ts: only",
      "packages/cli/src/adapters/plugins/key-owners-adapter.ts: pick",
      "packages/cli/src/adapters/plugins/key-owners-adapter.ts: wrapped",
    ]);
  });

  it("reports nothing for classes, methods, constants, overload signatures and nested functions", () => {
    const path = "packages/core/src/domain/history/commit.value-object.ts";
    const root = new FixtureTree({
      [path]: [
        "declare function ambient(): void;",
        "export class Commit {",
        "  shorten() {",
        "    const inner = () => 1;",
        "    return inner();",
        "  }",
        "  readonly label = () => this.shorten();",
        "}",
        "export const LIMIT = 1;",
        "export const NAMES = [1].map((n) => n);",
        "let reassigned = () => 1;",
        "",
      ].join("\n"),
    }).root;

    expect(existsSync(join(root, path))).toBe(true);
    expect(new NoModuleFunctions(root).violations()).toEqual([]);
  });

  it("the real tree matches its baseline", () => {
    expect(
      new RealTree().comparison("no-module-functions", (root) =>
        new NoModuleFunctions(root).violations(),
      ),
    ).toEqual({ unlisted: [], stale: [] });
  });

  it("a new top-level function in the structure sensor fails against its baseline, and its bin entry point is excluded", () => {
    const root = new FixtureTree({
      "packages/sensor-structure/src/bin.ts": "function main() {}\n",
      "packages/sensor-structure/src/overlay.ts": [
        "export function overlayDocument() {}",
        "const added = () => 1;",
        "",
      ].join("\n"),
    }).root;

    expect(
      new RealTree()
        .baseline("no-module-functions-sensor-structure")
        .compare(new NoModuleFunctions(root, [SENSOR_STRUCTURE]).violations())
        .unlisted,
    ).toEqual(["packages/sensor-structure/src/overlay.ts: added"]);
  });

  it("the structure sensor's tree matches its baseline", () => {
    expect(
      new RealTree().comparison(
        "no-module-functions-sensor-structure",
        (root) => new NoModuleFunctions(root, [SENSOR_STRUCTURE]).violations(),
      ),
    ).toEqual({ unlisted: [], stale: [] });
  });
});
