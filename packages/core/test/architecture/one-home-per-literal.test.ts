import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FixtureTree, RealTree, WORKED_EXAMPLE } from "./fixture-tree.js";
import { OneHomePerLiteral } from "./one-home-per-literal.js";

describe("each shared literal lives in one file", () => {
  it("reports {40} and {7,40} but not {64} or {41,64}, and the worked example's other literals", () => {
    expect(
      new OneHomePerLiteral(new FixtureTree(WORKED_EXAMPLE).root).violations(),
    ).toEqual([
      "packages/core/src/domain/folder-name.ts: .recognizer folder name",
      "packages/core/src/domain/folder-name.ts: plugin-name pattern",
      "packages/core/src/domain/history/commit.value-object.ts: commit-id pattern",
      "packages/core/src/domain/history/commit.value-object.ts: commit-id pattern",
    ]);
  });

  it("reads strings and each template part, in any scanned layer", () => {
    const root = new FixtureTree({
      "packages/cli/src/paths.ts": [
        "const sha = '[0-9a-fA-F]{40,}';",
        "const name = `^[A-Za-z0-9][A-Za-z0-9_-]*$`;",
        [
          "const folder = `$",
          "{root}/.recognizer/$",
          "{name}/.recognizer`;",
        ].join(""),
        "",
      ].join("\n"),
    }).root;

    expect(new OneHomePerLiteral(root).violations()).toEqual([
      "packages/cli/src/paths.ts: .recognizer folder name",
      "packages/cli/src/paths.ts: .recognizer folder name",
      "packages/cli/src/paths.ts: commit-id pattern",
      "packages/cli/src/paths.ts: plugin-name pattern",
    ]);
  });

  it("reports nothing for other hashes, names and folders", () => {
    const path = "packages/core/src/domain/describing/responsibility.ts";
    const root = new FixtureTree({
      [path]: [
        "const hash = /^[0-9a-f]{64}$/;",
        'const old = ".recognizer-old/cache";',
        'const name = "recognizer/cache";',
        "// .recognizer/ in a comment",
        "",
      ].join("\n"),
    }).root;

    expect(existsSync(join(root, path))).toBe(true);
    expect(new OneHomePerLiteral(root).violations()).toEqual([]);
  });

  it("the real tree matches its baseline", () => {
    expect(
      new RealTree().comparison("one-home-per-literal", (root) =>
        new OneHomePerLiteral(root).violations(),
      ),
    ).toEqual({ unlisted: [], stale: [] });
  });
});
