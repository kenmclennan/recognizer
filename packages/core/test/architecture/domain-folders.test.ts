import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DomainFolders } from "./domain-folders.js";
import { FixtureTree, RealTree, WORKED_EXAMPLE } from "./fixture-tree.js";

describe("domain files sit in a subdomain under a basename of their own", () => {
  it("reports the worked example's root file and shared basename", () => {
    expect(
      new DomainFolders(new FixtureTree(WORKED_EXAMPLE).root).violations(),
    ).toEqual([
      "packages/core/src/domain/folder-name.ts: at the domain root",
      "packages/core/src/domain/folder-name.ts: basename folder-name.ts also used elsewhere in domain/",
      "packages/core/src/domain/run/folder-name.ts: basename folder-name.ts also used elsewhere in domain/",
    ]);
  });

  it("reports nothing for subdomain files with distinct basenames", () => {
    const files = {
      "packages/core/src/domain/history/commit.value-object.ts": "export {};\n",
      "packages/core/src/domain/run/scan.entity.ts": "export {};\n",
      "packages/core/src/application/run/scan.entity.ts": "export {};\n",
    };
    const root = new FixtureTree(files).root;

    for (const path of Object.keys(files)) {
      expect(existsSync(join(root, path))).toBe(true);
    }

    expect(new DomainFolders(root).violations()).toEqual([]);
  });

  it("the real tree matches its baseline", () => {
    expect(
      new RealTree().comparison("domain-folders", (root) =>
        new DomainFolders(root).violations(),
      ),
    ).toEqual({
      unlisted: [],
      stale: [],
    });
  });
});
