import { describe, expect, it } from "vitest";
import {
  File,
  FindMatchesUseCase,
  Member,
  Repository,
} from "../../src/index.js";

function fileOf(path: string, members: Member[] = [], language = "python") {
  return new File({
    path,
    language,
    kind: "source",
    hash: null,
    members,
    entryPoint: false,
    annotations: [],
    actualOf: [],
  });
}

function memberOf(name: string, line?: number) {
  return new Member({ name, exported: true, kind: "function", line });
}

function shop(): Repository {
  return Repository.of({
    files: [
      fileOf("shop/domain/order.py", [
        memberOf("Order", 9),
        memberOf("new_order", 20),
      ]),
      fileOf("shop/adapters/store.py", [memberOf("OrderStore", 3)]),
      fileOf("shop/util.py", [memberOf("helper", 1)]),
    ],
  });
}

describe("findMatches", () => {
  it("returns files and members that match the text", () => {
    const found = new FindMatchesUseCase().find(shop(), "order");

    expect(found.files).toEqual([
      { path: "shop/domain/order.py", kind: "source" },
    ]);
    expect(
      found.members.map(({ module, name }) => `${module}::${name}`),
    ).toEqual([
      "shop/adapters/store.py::OrderStore",
      "shop/domain/order.py::Order",
      "shop/domain/order.py::new_order",
    ]);
  });

  it("is case-insensitive", () => {
    expect(new FindMatchesUseCase().find(shop(), "ORDER")).toEqual(
      new FindMatchesUseCase().find(shop(), "order"),
    );
  });

  it("returns empty lists when nothing matches", () => {
    expect(new FindMatchesUseCase().find(shop(), "zzzz")).toEqual({
      files: [],
      members: [],
    });
  });

  it("first path wins when one path is held in several languages", () => {
    const repository = Repository.of({
      files: [
        fileOf("a/x.py", [memberOf("first_hit")], "python"),
        fileOf("a/x.py", [memberOf("second_hit")], "typescript"),
      ],
    });

    expect(repository.filesAt("a/x.py")).toHaveLength(2);

    const found = new FindMatchesUseCase().find(repository, "hit");

    expect(found.members.map(({ name }) => name)).toEqual(["first_hit"]);
    expect(new FindMatchesUseCase().find(repository, "a/x").files).toHaveLength(
      1,
    );
  });

  it("sort keys order files by code unit", () => {
    const repository = Repository.of({
      files: [fileOf("a.py"), fileOf("B.py")],
    });

    expect(
      new FindMatchesUseCase()
        .find(repository, ".py")
        .files.map(({ path }) => path),
    ).toEqual(["B.py", "a.py"]);
  });

  it("sort keys order files supplied in reverse", () => {
    const repository = Repository.of({
      files: [fileOf("b.py"), fileOf("a.py")],
    });

    expect(
      new FindMatchesUseCase()
        .find(repository, ".py")
        .files.map(({ path }) => path),
    ).toEqual(["a.py", "b.py"]);
  });

  it("sort keys order members by line with none first and ties in scan order", () => {
    const repository = Repository.of({
      files: [
        fileOf("m.py", [
          memberOf("m_twenty", 20),
          memberOf("m_five", 5),
          memberOf("m_none"),
          memberOf("m_five_again", 5),
        ]),
      ],
    });

    expect(
      new FindMatchesUseCase()
        .find(repository, "m_")
        .members.map(({ name }) => name),
    ).toEqual(["m_none", "m_five", "m_five_again", "m_twenty"]);
  });

  it("returns every file and member for empty text", () => {
    const found = new FindMatchesUseCase().find(shop(), "");

    expect(found.files).toHaveLength(3);
    expect(found.members).toHaveLength(4);
  });
});
