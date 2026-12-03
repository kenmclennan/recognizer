import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FixtureTree, RealTree, WORKED_EXAMPLE } from "./fixture-tree.js";
import { OneCompositionRoot } from "./one-composition-root.js";

describe("adapters are built only in the composition root", () => {
  it("reports the worked example's fallbacks, one inside a call chain", () => {
    expect(
      new OneCompositionRoot(new FixtureTree(WORKED_EXAMPLE).root).violations(),
    ).toEqual([
      "packages/cli/src/wire.ts: new GitAdapter (?? fallback)",
      "packages/cli/src/wire.ts: new GitAdapter (?? fallback)",
    ]);
  });

  it("reports plain construction of a CLI adapter and an app source class", () => {
    const root = new FixtureTree({
      "packages/cli/src/adapters/git/git-adapter.ts":
        "export class GitAdapter {}\n",
      "packages/app/src/tree-source.ts": "export class TreeSource {}\n",
      "packages/cli/src/serve/service.ts": [
        "const git = new GitAdapter();",
        "const left = (new GitAdapter() as unknown) ?? 1;",
        "const argument = given ?? wrap(new GitAdapter());",
        "",
      ].join("\n"),
      "packages/app/src/view.ts": "const tree = new TreeSource();\n",
    }).root;

    expect(new OneCompositionRoot(root).violations()).toEqual([
      "packages/app/src/view.ts: new TreeSource",
      "packages/cli/src/serve/service.ts: new GitAdapter",
      "packages/cli/src/serve/service.ts: new GitAdapter",
      "packages/cli/src/serve/service.ts: new GitAdapter",
    ]);
  });

  it("reports a structure sensor adapter or a CLI adapter built in the structure sensor", () => {
    const root = new FixtureTree({
      "packages/cli/src/adapters/digest-adapter.ts":
        "export class DigestAdapter {}\n",
      "packages/sensor-structure/src/adapters/parsing-adapter.ts":
        "export class ParsingAdapter {}\n",
      "packages/sensor-structure/src/measure.ts": [
        "const parsing = new ParsingAdapter();",
        "const digest = new DigestAdapter();",
        "",
      ].join("\n"),
    }).root;

    expect(new OneCompositionRoot(root).violations()).toEqual([
      "packages/sensor-structure/src/measure.ts: new DigestAdapter",
      "packages/sensor-structure/src/measure.ts: new ParsingAdapter",
    ]);
  });

  it("reports nothing when adapters are passed in, not built", () => {
    const path = "packages/cli/src/wire.ts";
    const root = new FixtureTree({
      "packages/cli/src/adapters/git/git-adapter.ts":
        "export class GitAdapter {}\n",
      [path]: [
        "export class Wire {",
        "  constructor(private readonly git: GitAdapter) {}",
        "  cache = new Map<string, string>();",
        "}",
        "",
      ].join("\n"),
    }).root;

    expect(existsSync(join(root, path))).toBe(true);
    expect(new OneCompositionRoot(root).violations()).toEqual([]);
  });

  it("the real tree matches its baseline", () => {
    expect(
      new RealTree().comparison("one-composition-root", (root) =>
        new OneCompositionRoot(root).violations(),
      ),
    ).toEqual({ unlisted: [], stale: [] });
  });
});
