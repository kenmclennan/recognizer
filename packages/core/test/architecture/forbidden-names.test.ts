import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FixtureTree, RealTree, WORKED_EXAMPLE } from "./fixture-tree.js";
import { ForbiddenNames } from "./forbidden-names.js";

describe("the inner layers use no clock, JSON parsing, environment or subprocess", () => {
  it("reports the worked example's clock and JSON parsing", () => {
    expect(
      new ForbiddenNames(new FixtureTree(WORKED_EXAMPLE).root).violations(),
    ).toEqual([
      "packages/core/src/application/history/list-branches/list-branches.use-case.ts: JSON.parse",
      "packages/core/src/domain/folder-name.ts: Date.now",
      "packages/core/src/domain/run/folder-name.ts: new Date",
    ]);
  });

  it("reports the environment and subprocess imports, but not in adapters", () => {
    const root = new FixtureTree({
      "packages/core/src/application/run/start-run.ts": [
        'import { spawn } from "node:child_process";',
        'const exec = () => import("child_process");',
        "const home = process.env.HOME;",
        "",
      ].join("\n"),
      "packages/cli/src/run.ts": "const at = Date.now();\n",
    }).root;

    expect(new ForbiddenNames(root).violations()).toEqual([
      "packages/core/src/application/run/start-run.ts: child_process",
      "packages/core/src/application/run/start-run.ts: child_process",
      "packages/core/src/application/run/start-run.ts: process.env",
    ]);
  });

  it("reports nothing for a name in a string, a comment or a type", () => {
    const path = "packages/core/src/domain/history/commit.value-object.ts";
    const root = new FixtureTree({
      [path]: [
        "// Date.now() and JSON.parse",
        'const text = "Date.now JSON.parse process.env";',
        "export const stamp = (at: Date, clock: { now(): number }) => JSON.stringify(clock.now());",
        "",
      ].join("\n"),
    }).root;

    expect(existsSync(join(root, path))).toBe(true);
    expect(new ForbiddenNames(root).violations()).toEqual([]);
  });

  it("the real tree matches its baseline", () => {
    expect(
      new RealTree().comparison("forbidden-names", (root) =>
        new ForbiddenNames(root).violations(),
      ),
    ).toEqual({
      unlisted: [],
      stale: [],
    });
  });
});
