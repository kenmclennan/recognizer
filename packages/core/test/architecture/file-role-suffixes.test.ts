import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  FileRoleSuffixes,
  SENSOR_STRUCTURE_ROOTS,
} from "./file-role-suffixes.js";
import { FixtureTree, RealTree, WORKED_EXAMPLE } from "./fixture-tree.js";

describe("every domain, application and driven-adapter file names its role", () => {
  it("reports the worked example's files without a role suffix and accepts .service.ts", () => {
    expect(
      new FileRoleSuffixes(new FixtureTree(WORKED_EXAMPLE).root).violations(),
    ).toEqual([
      "packages/cli/src/adapters/filesystem/files-adapter.ts: not named after its technology (filesystem)",
      "packages/core/src/application/history/internal/pick.ts: not a .use-case.ts, .port.ts or .service.ts",
      "packages/core/src/application/services/retry.ts: not a .use-case.ts, .port.ts or .service.ts",
      "packages/core/src/domain/folder-name.ts: no domain role suffix",
      "packages/core/src/domain/run/folder-name.ts: no domain role suffix",
    ]);
  });

  it("reports nothing for files named after their role", () => {
    const files = Object.fromEntries(
      [
        "packages/core/src/domain/history/commit.value-object.ts",
        "packages/core/src/domain/history/branch.entity.ts",
        "packages/core/src/domain/history/branch-moved.event.ts",
        "packages/core/src/domain/history/is-merge.specification.ts",
        "packages/core/src/domain/history/history.repository.ts",
        "packages/core/src/domain/history/clock.port.ts",
        "packages/core/src/domain/history/merge-base.domain-service.ts",
        "packages/core/src/domain/history/error.ts",
        "packages/core/src/domain/history/commit-error.ts",
        "packages/core/src/domain/history/history-errors.ts",
        "packages/core/src/application/history/list-branches/list-branches.use-case.ts",
        "packages/core/src/application/history/list-branches/list-branches.port.ts",
        "packages/core/src/application/history/services/clock.service.ts",
        "packages/cli/src/adapters/git/git-adapter.ts",
        "packages/cli/src/adapters/index.ts",
        "packages/cli/src/wire.ts",
      ].map((path) => [path, "export {};\n"]),
    );
    const root = new FixtureTree(files).root;

    for (const path of Object.keys(files)) {
      expect(existsSync(join(root, path))).toBe(true);
    }

    expect(new FileRoleSuffixes(root).violations()).toEqual([]);
  });

  it("the real tree matches its baseline", () => {
    expect(
      new RealTree().comparison("file-role-suffixes", (root) =>
        new FileRoleSuffixes(root).violations(),
      ),
    ).toEqual({
      unlisted: [],
      stale: [],
    });
  });

  it("reports a structure sensor adapter not named after its technology", () => {
    const root = new FixtureTree({
      "packages/sensor-structure/src/adapters/git/git-adapter.ts":
        "export {};\n",
      "packages/sensor-structure/src/adapters/git/history-adapter.ts":
        "export {};\n",
      "packages/sensor-structure/src/measure.ts": "export {};\n",
    }).root;

    expect(
      new FileRoleSuffixes(root, SENSOR_STRUCTURE_ROOTS).violations(),
    ).toEqual([
      "packages/sensor-structure/src/adapters/git/history-adapter.ts: not named after its technology (git)",
    ]);
  });

  it("the structure sensor's tree matches its baseline", () => {
    expect(
      new RealTree().comparison("file-role-suffixes-sensor-structure", (root) =>
        new FileRoleSuffixes(root, SENSOR_STRUCTURE_ROOTS).violations(),
      ),
    ).toEqual({ unlisted: [], stale: [] });
  });
});
