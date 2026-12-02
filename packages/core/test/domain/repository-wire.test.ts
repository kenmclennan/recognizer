import { describe, expect, it } from "vitest";
import {
  Dependency,
  File,
  InvalidEntity,
  Library,
  Member,
  Repository,
  RepositoryWire,
  type RepositoryWireFields,
} from "../../src/index.js";

function file(path: string, language: string, members: Member[] = []) {
  return new File({
    path,
    language,
    kind: "source",
    hash: "h",
    members,
    entryPoint: false,
    annotations: [],
    actualOf: [],
  });
}

function sample(): Repository {
  const member = new Member({
    name: "Order",
    exported: true,
    kind: "class",
    line: 3,
    fields: [{ name: "id", type: "int", line: 4, private: false }],
    methods: [
      {
        name: "total",
        line: 6,
        params: [{ name: "tax", type: "float" }],
        returns: "float",
        tags: ["property"],
      },
    ],
    tags: ["dataclass"],
  });

  return Repository.of({
    files: [
      file("a/order.py", "python", [member]),
      file("b/web.ts", "typescript"),
    ],
    dependencies: [
      new Dependency({
        from: "a/order.py",
        to: "foreign:requests",
        toLibrary: true,
        language: "python",
        kind: "depends",
        line: 1,
        names: ["get"],
        via: ["a/order.py"],
        inferred: {
          parameter: "tax",
          methods: ["total"],
          class: "Order",
          implementations: ["Order"],
        },
      }),
    ],
    libraries: [new Library({ id: "foreign:requests", name: "requests" })],
    calls: [{ from: "a/order.py", to: "a/order.py", line: 6, how: "call" }],
    unresolvedImports: [{ from: "a/order.py", import: "nope", line: 2 }],
    testImports: [{ from: "b/web.ts", to: "a/order.py", names: ["Order"] }],
    extractions: [
      {
        language: "python",
        scanner: { name: "a-scanner", version: "0" },
        commit: null,
        modified: null,
        selection: {
          extensions: [".py"],
          skipDirectoryNames: [],
          skipDirectoryPrefixes: [],
          skipDirectorySuffixes: [],
          skipDirectoriesContaining: [],
          skipFileGlobs: [],
        },
        files: [{ path: "a/order.py", hash: "h" }],
      },
    ],
  });
}

const throughJson = (repository: Repository): RepositoryWireFields =>
  JSON.parse(JSON.stringify(RepositoryWire.of(repository)));

describe("the repository wire form", () => {
  it("round-trips a repository through JSON to an equal repository", () => {
    const repository = sample();

    expect(repository.files).toHaveLength(2);
    expect(repository.dependencies).toHaveLength(1);

    const rebuilt = new RepositoryWire(throughJson(repository)).repository();

    expect(JSON.stringify(rebuilt)).toBe(JSON.stringify(repository));
    expect(rebuilt).toEqual(repository);
  });

  it("leaves the derived folders off the wire", () => {
    expect(Object.keys(RepositoryWire.of(sample()))).not.toContain("folders");
  });

  it("refuses a wire whose file has an empty path", () => {
    const wire = throughJson(sample());
    const broken = {
      ...wire,
      files: [{ ...wire.files[0]!, path: "" }],
      dependencies: [],
    };

    expect(() => new RepositoryWire(broken).repository()).toThrow(
      InvalidEntity,
    );
    expect(() => new RepositoryWire(broken).repository()).toThrow(
      "path is empty",
    );
  });

  it("refuses a wire holding the same path twice in one language", () => {
    const wire = throughJson(sample());
    const broken = { ...wire, files: [wire.files[0]!, wire.files[0]!] };

    expect(() => new RepositoryWire(broken).repository()).toThrow(
      "a path is repeated within one language",
    );
  });
});
