import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FixtureTree, RealTree, WORKED_EXAMPLE } from "./fixture-tree.js";
import { NoExportedFunctions } from "./no-exported-functions.js";
import { SENSOR_STRUCTURE } from "./source-tree.js";

describe("no exported top-level functions", () => {
  it("reports the worked example's exported functions", () => {
    expect(
      new NoExportedFunctions(
        new FixtureTree(WORKED_EXAMPLE).root,
      ).violations(),
    ).toEqual([
      "packages/cli/src/wire.ts: file",
      "packages/cli/src/wire.ts: make",
      "packages/core/src/application/history/internal/pick.ts: pick",
      "packages/core/src/domain/folder-name.ts: now",
      "packages/core/src/domain/history/commit.value-object.ts: shorten",
      "packages/core/src/domain/run/folder-name.ts: stamp",
    ]);
  });

  it("reports every exported function form", () => {
    const root = new FixtureTree({
      "packages/app/src/forms.ts": [
        "export async function load() {}",
        "export const pick = function () {};",
        "const local = () => 1;",
        "function inner() {}",
        "const value = 1;",
        "export { local, inner as renamed, value };",
        "",
      ].join("\n"),
      "packages/app/src/default-function.ts":
        "export default function named() {}\n",
      "packages/app/src/default-arrow.ts": "export default () => 1;\n",
    }).root;

    expect(new NoExportedFunctions(root).violations()).toEqual([
      "packages/app/src/default-arrow.ts: default",
      "packages/app/src/default-function.ts: default",
      "packages/app/src/forms.ts: load",
      "packages/app/src/forms.ts: local",
      "packages/app/src/forms.ts: pick",
      "packages/app/src/forms.ts: renamed",
    ]);
  });

  it("reports nothing for classes, constants and unexported functions", () => {
    const path = "packages/core/src/domain/history/commit.value-object.ts";
    const root = new FixtureTree({
      [path]: [
        "export class Commit {",
        "  shorten() {",
        '    return "";',
        "  }",
        "}",
        "const local = () => 1;",
        "export const LIMIT = local();",
        "",
      ].join("\n"),
    }).root;

    expect(existsSync(join(root, path))).toBe(true);
    expect(new NoExportedFunctions(root).violations()).toEqual([]);
  });

  it("the real tree matches its baseline", () => {
    expect(
      new RealTree().comparison("no-exported-functions", (root) =>
        new NoExportedFunctions(root).violations(),
      ),
    ).toEqual({ unlisted: [], stale: [] });
  });

  it("the structure sensor's tree matches its baseline", () => {
    expect(
      new RealTree().comparison(
        "no-exported-functions-sensor-structure",
        (root) =>
          new NoExportedFunctions(root, [SENSOR_STRUCTURE]).violations(),
      ),
    ).toEqual({ unlisted: [], stale: [] });
  });
});
