import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { domainFolders } from "./domain-folders.js";
import {
  realTreeComparison,
  WORKED_EXAMPLE,
  writeTree,
} from "./fixture-tree.js";

describe("domain files sit in a subdomain under a basename of their own", () => {
  it("reports the worked example's root file and shared basename", () => {
    expect(domainFolders(writeTree(WORKED_EXAMPLE))).toEqual([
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
    const root = writeTree(files);

    for (const path of Object.keys(files)) {
      expect(existsSync(join(root, path))).toBe(true);
    }

    expect(domainFolders(root)).toEqual([]);
  });

  it("the real tree matches its baseline", () => {
    expect(realTreeComparison("domain-folders", domainFolders)).toEqual({
      unlisted: [],
      stale: [],
    });
  });
});
