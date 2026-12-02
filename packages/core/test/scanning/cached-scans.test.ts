import { describe, expect, it } from "vitest";
import { CachedScans, type Extraction, Repository } from "../../src/index.js";

const SELECTION = {
  extensions: [],
  skipDirectoryNames: [],
  skipDirectoryPrefixes: [],
  skipDirectorySuffixes: [],
  skipDirectoriesContaining: [],
  skipFileGlobs: [],
};

function extraction(overrides: Partial<Extraction> = {}): Extraction {
  return {
    language: "python",
    scanner: { name: "s", version: "1" },
    commit: "c1",
    modified: false,
    selection: SELECTION,
    files: [
      { path: "a.py", hash: "ha" },
      { path: "b.py", hash: "hb" },
    ],
    ...overrides,
  };
}

const hashes: Record<string, string> = { "a.py": "ha", "b.py": "hb" };
const hashOf = (path: string) => hashes[path] ?? null;

function reusable(
  extractions: Extraction[],
  head: string,
  hashing: (path: string) => string | null,
): boolean {
  return CachedScans.of([Repository.of({ extractions })]).isReusableAt(
    head,
    hashing,
  );
}

describe("CachedScans.isReusableAt", () => {
  it("is reusable when commit, modified flag and every hash agree", () => {
    expect(reusable([extraction()], "c1", hashOf)).toBe(true);
  });

  it("is not reusable when the commit differs", () => {
    expect(reusable([extraction()], "c2", hashOf)).toBe(false);
  });

  it("is not reusable when the scan was of a modified tree", () => {
    expect(reusable([extraction({ modified: true })], "c1", hashOf)).toBe(
      false,
    );
  });

  it("is not reusable when the modified flag is absent", () => {
    expect(reusable([extraction({ modified: null })], "c1", hashOf)).toBe(
      false,
    );
  });

  it("is not reusable when one hash among several differs", () => {
    expect(
      reusable([extraction()], "c1", (path) =>
        path === "b.py" ? "other" : hashOf(path),
      ),
    ).toBe(false);
  });

  it("is reusable for an empty extraction list", () => {
    expect(reusable([], "c1", hashOf)).toBe(true);
  });
});

describe("CachedScans.of", () => {
  it("has no repository when any language has no cache", () => {
    expect(
      CachedScans.of([
        Repository.of({ extractions: [extraction()] }),
        null,
      ]).repository(),
    ).toBeNull();
  });

  it("is not reusable when any language has no cache", () => {
    expect(CachedScans.of([null]).isReusableAt("c1", hashOf)).toBe(false);
  });
});
