import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  realTreeComparison,
  WORKED_EXAMPLE,
  writeTree,
} from "./fixture-tree.js";
import { noExportedFunctions } from "./no-exported-functions.js";
import { SENSOR_STRUCTURE } from "./source-tree.js";

describe("no exported top-level functions", () => {
  it("reports the worked example's exported functions", () => {
    expect(noExportedFunctions(writeTree(WORKED_EXAMPLE))).toEqual([
      "packages/cli/src/wire.ts: file",
      "packages/cli/src/wire.ts: make",
      "packages/core/src/application/history/internal/pick.ts: pick",
      "packages/core/src/domain/folder-name.ts: now",
      "packages/core/src/domain/history/commit.value-object.ts: shorten",
      "packages/core/src/domain/run/folder-name.ts: stamp",
    ]);
  });

  it("reports every exported function form", () => {
    const root = writeTree({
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
    });

    expect(noExportedFunctions(root)).toEqual([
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
    const root = writeTree({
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
    });

    expect(existsSync(join(root, path))).toBe(true);
    expect(noExportedFunctions(root)).toEqual([]);
  });

  it("the real tree matches its baseline", () => {
    expect(
      realTreeComparison("no-exported-functions", noExportedFunctions),
    ).toEqual({ unlisted: [], stale: [] });
  });

  it("the structure sensor's tree matches its baseline", () => {
    expect(
      realTreeComparison("no-exported-functions-sensor-structure", (root) =>
        noExportedFunctions(root, [SENSOR_STRUCTURE]),
      ),
    ).toEqual({ unlisted: [], stale: [] });
  });
});
