import { describe, expect, it } from "vitest";
import {
  type CachedScan,
  CorruptCache,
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

function loaded(language: string, commit = "c1"): CachedScan {
  return { kind: "loaded", repository: scanned(language, commit) };
}

interface Sources {
  readCached(language: string): CachedScan;
  commit(): string | null;
  dirtyPaths(): readonly string[] | null;
  hashOf(file: string): string | null;
}

const ROOT = RepositoryRoot.of("/work/repository");

function sources(overrides: Partial<Sources> = {}) {
  const hashed: string[] = [];
  const read: string[] = [];
  const given: Sources = {
    readCached: (language) => loaded(language),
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
    const { made } = sources({ readCached: () => ({ kind: "absent" }) });

    expect(made.stateOf(ROOT, ["python"])).toEqual({
      state: "missing",
    });
  });

  it("is missing when one of two languages has no cache", () => {
    const { made } = sources({
      readCached: (language) =>
        language === "python" ? loaded("python") : { kind: "absent" },
    });

    expect(made.stateOf(ROOT, ["python", "kotlin"])).toEqual({
      state: "missing",
    });
  });

  it("is missing when a cache is under an older schema version", () => {
    const { made } = sources({
      readCached: () => ({ kind: "stale", version: 1 }),
    });

    expect(made.stateOf(ROOT, ["python"])).toEqual({
      state: "missing",
    });
  });

  it("is corrupt, naming the cache, when one of two caches cannot be read", () => {
    const cache = new CorruptCache(
      ".recognizer/cache/scan.kotlin.json",
      "Unexpected end of JSON input",
    );
    const { made } = sources({
      readCached: (language) =>
        language === "python" ? loaded("python") : cache,
    });

    expect(made.stateOf(ROOT, ["python", "kotlin"])).toEqual({
      state: "corrupt",
      cache,
    });
  });

  it("is stale when the commit differs", () => {
    const { made } = sources({
      readCached: (language) => loaded(language, "old"),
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
      readCached: (language) => loaded(language, "old"),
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
