import { describe, expect, it } from "vitest";
import {
  Dependency,
  File,
  type FileKind,
  type FindingNote,
  ListModulesUseCase,
  type ModuleQuery,
  Repository,
} from "../../src/index.js";

function fileOf(path: string, kind: FileKind = "source", language = "python") {
  return new File({
    path,
    language,
    kind,
    hash: null,
    members: [],
    entryPoint: false,
    annotations: [],
    actualOf: [],
  });
}

function use(from: string, to: string) {
  return new Dependency({
    from,
    to,
    toLibrary: false,
    language: "python",
    kind: "depends",
    line: 1,
  });
}

function note(): FindingNote {
  return { severity: "warning", text: "t", why: "w" };
}

function query(overrides: Partial<ModuleQuery> = {}): ModuleQuery {
  return {
    withFindings: false,
    minUses: null,
    minUsedBy: null,
    sort: "id",
    reverse: false,
    limit: null,
    ...overrides,
  };
}

function world() {
  return Repository.of({
    files: [fileOf("app/a.py"), fileOf("app/b.py"), fileOf("lib/c.py")],
    dependencies: [
      use("app/a.py", "app/b.py"),
      use("app/a.py", "lib/c.py"),
      use("app/b.py", "lib/c.py"),
    ],
  });
}

const findings = new Map([
  ["lib/c.py", [note(), note()]],
  ["app/a.py", [note()]],
]);

function ids(rows: { id: string }[]) {
  return rows.map((row) => row.id);
}

describe("listModules", () => {
  it("lists every module in id order with the total", () => {
    const listing = new ListModulesUseCase().list(world(), findings, query());

    expect(listing.total).toBe(3);
    expect(listing.rows).toEqual([
      { id: "app/a.py", kind: "source", uses: 2, usedBy: 0, findings: 1 },
      { id: "app/b.py", kind: "source", uses: 1, usedBy: 1, findings: 0 },
      { id: "lib/c.py", kind: "source", uses: 0, usedBy: 2, findings: 2 },
    ]);
  });

  it.each([
    ["app", ["app/a.py", "app/b.py"]],
    ["app/", ["app/a.py", "app/b.py"]],
    ["app//", ["app/a.py", "app/b.py"]],
    ["ap", []],
  ])("filters by folder %s and keeps the total", (folder, expected) => {
    const listing = new ListModulesUseCase().list(
      world(),
      findings,
      query({ folder }),
    );

    expect(ids(listing.rows)).toEqual(expected);
    expect(listing.total).toBe(3);
  });

  it("keeps only modules with findings", () => {
    const listing = new ListModulesUseCase().list(
      world(),
      findings,
      query({ withFindings: true }),
    );

    expect(ids(listing.rows)).toEqual(["app/a.py", "lib/c.py"]);
  });

  it("filters by bounds, inclusive of the bound", () => {
    const run = (overrides: Partial<ModuleQuery>) =>
      ids(
        new ListModulesUseCase().list(world(), findings, query(overrides)).rows,
      );

    expect(run({ minUses: 1 })).toEqual(["app/a.py", "app/b.py"]);
    expect(run({ minUsedBy: 1 })).toEqual(["app/b.py", "lib/c.py"]);
    expect(run({ minUses: 2 })).toEqual(["app/a.py"]);
    expect(run({ minUses: 1, minUsedBy: 1 })).toEqual(["app/b.py"]);
  });

  it("sorts descending by each key with ties by id", () => {
    const repository = Repository.of({
      files: [fileOf("z.py"), fileOf("m.py"), fileOf("a.py"), fileOf("t.py")],
      dependencies: [use("z.py", "t.py"), use("m.py", "t.py")],
    });
    const tied = new Map([
      ["z.py", [note()]],
      ["a.py", [note()]],
    ]);
    const run = (sort: ModuleQuery["sort"]) =>
      ids(
        new ListModulesUseCase().list(repository, tied, query({ sort })).rows,
      );

    expect(run("uses")).toEqual(["m.py", "z.py", "a.py", "t.py"]);
    expect(run("used-by")).toEqual(["t.py", "a.py", "m.py", "z.py"]);
    expect(run("findings")).toEqual(["a.py", "z.py", "m.py", "t.py"]);
  });

  it("sorts id ascending by code unit", () => {
    const repository = Repository.of({
      files: [fileOf("a.py"), fileOf("B.py")],
    });

    expect(
      ids(new ListModulesUseCase().list(repository, new Map(), query()).rows),
    ).toEqual(["B.py", "a.py"]);
  });

  it("reverses after sorting and limits after reversing", () => {
    const run = (overrides: Partial<ModuleQuery>) =>
      ids(
        new ListModulesUseCase().list(world(), findings, query(overrides)).rows,
      );

    expect(run({ reverse: true })).toEqual([
      "lib/c.py",
      "app/b.py",
      "app/a.py",
    ]);
    expect(run({ reverse: true, limit: 1 })).toEqual(["lib/c.py"]);
    expect(run({ limit: 1 })).toEqual(["app/a.py"]);
    expect(run({ limit: 10 })).toHaveLength(3);
  });

  it("carries each file's kind", () => {
    const repository = Repository.of({
      files: [fileOf("a.py"), fileOf("b.proto", "interface", "protobuf")],
    });
    const rows = new ListModulesUseCase().list(
      repository,
      new Map(),
      query(),
    ).rows;

    expect(rows.map((row) => row.kind)).toEqual(["source", "interface"]);
  });

  it("gives one row when a path is held in two languages", () => {
    const repository = Repository.of({
      files: [fileOf("x.py"), fileOf("x.py", "source", "typescript")],
    });

    expect(repository.filesAt("x.py")).toHaveLength(2);
    expect(
      ids(new ListModulesUseCase().list(repository, new Map(), query()).rows),
    ).toEqual(["x.py"]);
  });
});
