import { describe, expect, it } from "vitest";
import {
  Dependency,
  File,
  Member,
  Neighbours,
  Repository,
  ShowModuleUseCase,
} from "../../src/index.js";

function edge(from: string, to: string, kind: "depends" | "declares") {
  return new Dependency({
    from,
    to,
    toLibrary: false,
    language: "python",
    kind,
    line: 1,
  });
}

function world(extra: Member[] = []) {
  const members = [
    new Member({
      name: "Box",
      exported: true,
      kind: "class",
      fields: [
        { name: "open", line: 2, private: false },
        { name: "secret", line: 3, private: true },
      ],
      methods: [
        { name: "show", line: 4 },
        { name: "hide", line: 5, private: true },
      ],
    }),
    new Member({ name: "helper", exported: false, kind: "function" }),
    new Member({ name: "LIMIT", exported: true, kind: "constant" }),
    ...extra,
  ];
  const file = (path: string, list: Member[]) =>
    new File({
      path,
      language: "python",
      kind: "source",
      hash: null,
      members: list,
      entryPoint: false,
      annotations: [],
      actualOf: [],
    });

  return Repository.of({
    files: [file("pkg/m.py", members), file("pkg/n.py", [])],
    dependencies: [
      edge("pkg/m.py", "pkg/n.py", "depends"),
      edge("pkg/m.py", "pkg/n.py", "declares"),
      edge("pkg/n.py", "pkg/m.py", "depends"),
    ],
  });
}

describe("showModule", () => {
  it("hides non-exported members and private fields and methods, counting each", () => {
    const shown = new ShowModuleUseCase().show(world(), "pkg/m.py", false);

    expect(shown?.members.map((one) => one.member.name)).toEqual([
      "Box",
      "LIMIT",
    ]);

    const box = shown?.members[0];

    expect(box?.fields?.map((one) => one.name)).toEqual(["open"]);
    expect(box?.methods?.map((one) => one.name)).toEqual(["show"]);
    expect(shown?.hidden).toBe(3);
    expect(shown?.members[1]?.fields).toBeUndefined();
    expect(shown?.members[1]?.methods).toBeUndefined();
  });

  it("shows everything with private", () => {
    const shown = new ShowModuleUseCase().show(world(), "pkg/m.py", true);

    expect(shown?.members.map((one) => one.member.name)).toEqual([
      "Box",
      "helper",
      "LIMIT",
    ]);
    expect(shown?.members[0]?.fields).toHaveLength(2);
    expect(shown?.members[0]?.methods).toHaveLength(2);
    expect(shown?.hidden).toBe(0);
  });

  it("keeps a stated visibility and falls back by export", () => {
    const shown = new ShowModuleUseCase().show(
      world([
        new Member({ name: "P", exported: true, visibility: "protected" }),
      ]),
      "pkg/m.py",
      true,
    );

    expect(shown?.members.map((one) => one.visibility)).toEqual([
      "public",
      "private",
      "public",
      "protected",
    ]);
  });

  it("holds only this module's counted edges and its counts", () => {
    const repository = world();
    const shown = new ShowModuleUseCase().show(repository, "pkg/m.py", false);
    const counts = Neighbours.moduleCounts(
      Neighbours.neighbourSets(
        repository.dependencies.filter((one) => one.countsAsEdge),
        new Set(Neighbours.moduleNames(repository)),
      ),
      "pkg/m.py",
    );

    expect(shown?.edges.map((one) => `${one.from}>${one.to}`)).toEqual([
      "pkg/m.py>pkg/n.py",
    ]);
    expect(shown?.uses).toBe(counts.uses);
    expect(shown?.usedBy).toBe(counts.usedBy);
    expect(shown?.kind).toBe("source");
  });

  it("returns undefined for a non-module and a folder", () => {
    expect(
      new ShowModuleUseCase().show(world(), "pkg/nope.py", false),
    ).toBeUndefined();
    expect(new ShowModuleUseCase().show(world(), "pkg", false)).toBeUndefined();
  });
});
