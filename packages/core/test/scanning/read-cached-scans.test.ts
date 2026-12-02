import { describe, expect, it } from "vitest";
import {
  type Extraction,
  ReadCachedScansUseCase,
  Repository,
  RepositoryRoot,
} from "../../src/index.js";

const SELECTION = {
  extensions: [],
  skipDirectoryNames: [],
  skipDirectoryPrefixes: [],
  skipDirectorySuffixes: [],
  skipDirectoriesContaining: [],
  skipFileGlobs: [],
};

function scanned(language: string, commit = "c1"): Repository {
  const extraction: Extraction = {
    language,
    scanner: { name: "s", version: "1" },
    commit,
    modified: false,
    selection: SELECTION,
    files: [{ path: "a.py", hash: "ha" }],
  };

  return Repository.of({ extractions: [extraction] });
}

interface Sources {
  readCached(language: string): Repository | null;
  commit(): string | null;
  dirtyPaths(): readonly string[] | null;
  hashOf(file: string): string | null;
}

const ROOT = RepositoryRoot.of("/work/repository");

function sources(overrides: Partial<Sources> = {}) {
  const hashed: string[] = [];
  const read: string[] = [];
  const given: Sources = {
    readCached: (language) => scanned(language),
    commit: () => "c1",
    dirtyPaths: () => [],
    hashOf: () => "ha",
    ...overrides,
  };
  const made = new ReadCachedScansUseCase(
    {
      readCached: (_root, language) => {
        read.push(language);

        return given.readCached(language);
      },
      currentHash: (_root, file) => {
        hashed.push(file);

        return given.hashOf(file);
      },
    },
    { commit: () => given.commit(), dirtyPaths: () => given.dirtyPaths() },
  );

  return { made, hashed, read };
}

describe("ReadCachedScansUseCase.stateOf", () => {
  it("is current for a cache at the current commit with a clean tree", () => {
    const { made } = sources();

    expect(made.stateOf(ROOT, ["python"])).toMatchObject({
      state: "current",
    });
  });

  it("is missing when a language has no cache", () => {
    const { made } = sources({ readCached: () => null });

    expect(made.stateOf(ROOT, ["python"])).toEqual({
      state: "missing",
    });
  });

  it("is missing when one of two languages has no cache", () => {
    const { made } = sources({
      readCached: (language) =>
        language === "python" ? scanned("python") : null,
    });

    expect(made.stateOf(ROOT, ["python", "kotlin"])).toEqual({
      state: "missing",
    });
  });

  it("is stale when the commit differs", () => {
    const { made } = sources({
      readCached: (language) => scanned(language, "old"),
    });

    expect(made.stateOf(ROOT, ["python"])).toEqual({
      state: "stale",
      reason: "scan",
    });
  });

  it("is stale for a scan when there is no commit", () => {
    const { made } = sources({ commit: () => null });

    expect(made.stateOf(ROOT, ["python"])).toEqual({
      state: "stale",
      reason: "scan",
    });
  });

  it("is stale for a scan when the commit differs", () => {
    const { made } = sources({
      readCached: (language) => scanned(language, "old"),
    });

    expect(made.stateOf(ROOT, ["python"])).toEqual({
      state: "stale",
      reason: "scan",
    });
  });

  it("is stale for a scan when a file's hash differs", () => {
    const { made } = sources({ hashOf: () => "changed" });

    expect(made.stateOf(ROOT, ["python"])).toEqual({
      state: "stale",
      reason: "scan",
    });
  });

  it("is stale for a scan when git could not report the dirty paths", () => {
    const { made } = sources({ dirtyPaths: () => null });

    expect(made.stateOf(ROOT, ["python"])).toEqual({
      state: "stale",
      reason: "scan",
    });
  });

  it("is stale and names the paths when the tree is dirty", () => {
    const { made, hashed, read } = sources({
      dirtyPaths: () => ["a.py", "b.py"],
    });

    expect(made.stateOf(ROOT, ["python"])).toEqual({
      state: "stale",
      reason: "uncommitted",
      paths: ["a.py", "b.py"],
    });
    expect(read).toEqual(["python"]);
    expect(hashed).toEqual([]);
  });
});
