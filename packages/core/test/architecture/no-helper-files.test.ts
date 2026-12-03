import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FixtureTree, RealTree, WORKED_EXAMPLE } from "./fixture-tree.js";
import { NoHelperFiles } from "./no-helper-files.js";
import { SENSOR_STRUCTURE } from "./source-tree.js";

describe("no helper files in the application or adapter layer", () => {
  it("reports the worked example's function-only modules and internal/ files", () => {
    expect(
      new NoHelperFiles(new FixtureTree(WORKED_EXAMPLE).root).violations(),
    ).toEqual([
      "packages/app/src/main.ts: declares no class, interface or type",
      "packages/cli/src/wire.ts: declares no class, interface or type",
      "packages/core/src/application/history/internal/pick.ts: under internal/",
    ]);
  });

  it("reports nothing for files declaring a class, interface or type, nor for domain files", () => {
    const files = {
      "packages/cli/src/wire.ts": "export class Wire {}\n",
      "packages/app/src/view.ts": "export type View = { name: string };\n",
      "packages/core/src/application/history/list-branches/list-branches.port.ts":
        "export interface ListBranches {}\n",
      "packages/core/src/domain/history/limits.ts": "export const LIMIT = 1;\n",
    };
    const root = new FixtureTree(files).root;

    for (const path of Object.keys(files)) {
      expect(existsSync(join(root, path))).toBe(true);
    }

    expect(new NoHelperFiles(root).violations()).toEqual([]);
  });

  it("the real tree matches its baseline", () => {
    expect(
      new RealTree().comparison("no-helper-files", (root) =>
        new NoHelperFiles(root).violations(),
      ),
    ).toEqual({
      unlisted: [],
      stale: [],
    });
  });

  it("the structure sensor's tree matches its baseline", () => {
    expect(
      new RealTree().comparison("no-helper-files-sensor-structure", (root) =>
        new NoHelperFiles(root, [SENSOR_STRUCTURE]).violations(),
      ),
    ).toEqual({ unlisted: [], stale: [] });
  });
});
