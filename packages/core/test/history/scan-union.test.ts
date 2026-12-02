import { describe, expect, it } from "vitest";
import { Dependency, File, Repository, ScanUnion } from "../../src/index.js";

const file = (path: string) =>
  new File({
    path,
    language: "python",
    kind: "source",
    hash: null,
    members: [],
    entryPoint: false,
    annotations: [],
    actualOf: [],
  });

const scan = (ids: string[], edges: [string, string][]) =>
  Repository.of({
    files: ids.map(file),
    dependencies: edges.map(
      ([from, to], line) =>
        new Dependency({
          from,
          to,
          toLibrary: false,
          language: "python",
          kind: "depends",
          line: line + 1,
        }),
    ),
  });

describe("unionScans", () => {
  const head = scan(["p/a.py", "p/b.py"], [["p/a.py", "p/b.py"]]);
  const base = scan(
    ["p/a.py", "p/b.py", "p/gone.py", "q/other.py"],
    [
      ["p/a.py", "p/b.py"],
      ["p/gone.py", "p/a.py"],
      ["p/gone.py", "q/other.py"],
    ],
  );

  it("adds a removed base module with its edge to a surviving module", () => {
    const union = ScanUnion.of(head, base, ["p/gone.py"]).repository();
    const ids = union.files.map((one) => one.path);
    const edges = union.dependencies.map((edge) => `${edge.from}>${edge.to}`);

    expect(ids.length).toBeGreaterThan(head.files.length);
    expect(ids).toEqual(["p/a.py", "p/b.py", "p/gone.py"]);
    expect(edges).toEqual(["p/a.py>p/b.py", "p/gone.py>p/a.py"]);
  });

  it("omits an edge whose far end is in neither scan", () => {
    const union = ScanUnion.of(head, base, ["p/gone.py"]).repository();

    expect(union.files.length).toBeGreaterThan(head.files.length);
    expect(union.dependencies.some((edge) => edge.to === "q/other.py")).toBe(
      false,
    );
  });

  it("returns the head unchanged without a base or removed ids", () => {
    expect(ScanUnion.of(head, null, ["p/gone.py"]).repository()).toBe(head);
    expect(ScanUnion.of(head, base, []).repository()).toBe(head);
  });

  it("does not duplicate a module the head still has", () => {
    expect(ScanUnion.of(head, base, ["p/a.py"]).repository()).toBe(head);
  });

  it("adds the removed id that resolves in the base and drops the one that does not", () => {
    const union = ScanUnion.of(head, base, [
      "p/gone.py",
      "nowhere.py",
    ]).repository();

    expect(union.files.length).toBeGreaterThan(head.files.length);
    expect(union.files.map((one) => one.path)).toEqual([
      "p/a.py",
      "p/b.py",
      "p/gone.py",
    ]);
  });
});
