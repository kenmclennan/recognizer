import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  realTreeComparison,
  WORKED_EXAMPLE,
  writeTree,
} from "./fixture-tree.js";
import { forbiddenNames } from "./forbidden-names.js";

describe("the inner layers use no clock, JSON parsing, environment or subprocess", () => {
  it("reports the worked example's clock and JSON parsing", () => {
    expect(forbiddenNames(writeTree(WORKED_EXAMPLE))).toEqual([
      "packages/core/src/application/history/list-branches/list-branches.use-case.ts: JSON.parse",
      "packages/core/src/domain/folder-name.ts: Date.now",
      "packages/core/src/domain/run/folder-name.ts: new Date",
    ]);
  });

  it("reports the environment and subprocess imports, but not in adapters", () => {
    const root = writeTree({
      "packages/core/src/application/run/start-run.ts": [
        'import { spawn } from "node:child_process";',
        'const exec = () => import("child_process");',
        "const home = process.env.HOME;",
        "",
      ].join("\n"),
      "packages/cli/src/run.ts": "const at = Date.now();\n",
    });

    expect(forbiddenNames(root)).toEqual([
      "packages/core/src/application/run/start-run.ts: child_process",
      "packages/core/src/application/run/start-run.ts: child_process",
      "packages/core/src/application/run/start-run.ts: process.env",
    ]);
  });

  it("reports nothing for a name in a string, a comment or a type", () => {
    const path = "packages/core/src/domain/history/commit.value-object.ts";
    const root = writeTree({
      [path]: [
        "// Date.now() and JSON.parse",
        'const text = "Date.now JSON.parse process.env";',
        "export const stamp = (at: Date, clock: { now(): number }) => JSON.stringify(clock.now());",
        "",
      ].join("\n"),
    });

    expect(existsSync(join(root, path))).toBe(true);
    expect(forbiddenNames(root)).toEqual([]);
  });

  it("the real tree matches its baseline", () => {
    expect(realTreeComparison("forbidden-names", forbiddenNames)).toEqual({
      unlisted: [],
      stale: [],
    });
  });
});
