import { describe, expect, it } from "vitest";
import { cardOf, isAbsent } from "../../src/finding-card";
import { EMPTY_CATALOG } from "../../src/finding-catalog";
import { findingRows } from "../../src/findings-order";
import { structureCatalog } from "../fixtures";
import {
  type FindingLiteral,
  sensorFindingsFrom,
} from "./sensor-findings-from";

function rowOf(partial: FindingLiteral) {
  const [row] = findingRows([
    sensorFindingsFrom({
      findings_version: 1,
      sensor: { name: "s", version: "1" },
      commit: "c",
      modified: false,
      settings: {},
      findings: [
        {
          id: "x",
          kind: "cycle",
          severity: "warning",
          principle: "p",
          summary: "sum",
          evidence: { modules: [] },
          ...partial,
        },
      ],
    }),
  ]);

  return row as NonNullable<typeof row>;
}

describe("cardOf subject", () => {
  it("names a module finding by its file name and folder", () => {
    const card = cardOf(
      rowOf({
        kind: "orphan",
        evidence: { modules: ["app/adapters/audit.py"] },
      }),
      EMPTY_CATALOG,
    );

    expect([card.name, card.folder]).toEqual(["audit.py", "app/adapters"]);
  });

  it("leaves the folder empty for a top-level module", () => {
    expect(
      cardOf(
        rowOf({ kind: "orphan", evidence: { modules: ["main.py"] } }),
        EMPTY_CATALOG,
      ).folder,
    ).toBe("");
  });

  it("names a member finding by its first member and that module's folder", () => {
    const card = cardOf(
      rowOf({
        kind: "crap",
        evidence: {
          modules: ["src/footer.py"],
          members: [{ module: "src/footer.py", name: "StatusBar.report" }],
        },
      }),
      EMPTY_CATALOG,
    );

    expect([card.name, card.folder]).toEqual(["StatusBar.report", "src"]);
  });
});

describe("cardOf rows", () => {
  it("lists modules then edges for an edge finding", () => {
    const card = cardOf(
      rowOf({
        evidence: {
          modules: ["a/x.py", "a/y.py"],
          edges: [
            { from: "a/x.py", to: "a/y.py" },
            { from: "a/y.py", to: "a/x.py" },
          ],
        },
      }),
      EMPTY_CATALOG,
    );

    expect(card.rows).toEqual([
      { kind: "module", module: "a/x.py", name: "x.py", folder: "a" },
      { kind: "module", module: "a/y.py", name: "y.py", folder: "a" },
      { kind: "edge", from: "a/x.py", to: "a/y.py" },
      { kind: "edge", from: "a/y.py", to: "a/x.py" },
    ]);
  });

  it("a violation card has one edge row per import with its lines", () => {
    const card = cardOf(
      rowOf({
        kind: "rule-violation",
        severity: "violation",
        evidence: {
          modules: ["c/App.kt"],
          edges: [
            { from: "c/App.kt", to: "a/P1.kt", kind: "depends", lines: [3] },
            { from: "c/App.kt", to: "a/P2.kt", kind: "depends", lines: [7] },
          ],
        },
      }),
      EMPTY_CATALOG,
    );

    expect(card.rows).toEqual([
      { kind: "module", module: "c/App.kt", name: "App.kt", folder: "c" },
      { kind: "edge", from: "c/App.kt", to: "a/P1.kt", lines: [3] },
      { kind: "edge", from: "c/App.kt", to: "a/P2.kt", lines: [7] },
    ]);
  });

  it("lists one member row per member for a duplication finding", () => {
    const card = cardOf(
      rowOf({
        kind: "duplication",
        evidence: {
          modules: ["s/items.py", "s/steps.py"],
          members: [
            { module: "s/items.py", name: "parse_item" },
            { module: "s/steps.py", name: "parse_step" },
          ],
        },
      }),
      EMPTY_CATALOG,
    );

    expect(card.rows.map((row) => row.kind)).toEqual(["member", "member"]);
    expect(card.rows[1]).toEqual({
      kind: "member",
      module: "s/steps.py",
      name: "parse_step",
      folder: "s",
    });
  });
});

describe("cardOf orphan test importers", () => {
  const orphan = (test_importers?: { file: string; names: string[] }[]) =>
    cardOf(
      rowOf({
        kind: "orphan",
        evidence: {
          modules: ["app/fake.py"],
          ...(test_importers ? { test_importers } : {}),
        },
      }),
      structureCatalog(),
    );

  it("adds one test row per file after the module row, in order", () => {
    const card = orphan([
      { file: "tests/unit/test_a.py", names: ["Fake"] },
      { file: "tests/test_b.py", names: [] },
    ]);

    expect(card.sentence).toContain("imported only by 2 test files");
    expect(card.rows).toEqual([
      { kind: "module", module: "app/fake.py", name: "fake.py", folder: "app" },
      {
        kind: "test",
        file: "tests/unit/test_a.py",
        name: "test_a.py",
        folder: "tests/unit",
        names: ["Fake"],
      },
      {
        kind: "test",
        file: "tests/test_b.py",
        name: "test_b.py",
        folder: "tests",
        names: [],
      },
    ]);
  });

  it("never marks a test row absent from the canvas", () => {
    const rows = orphan([{ file: "tests/test_a.py", names: [] }]).rows;

    expect(rows.map((row) => isAbsent(row, (id) => id, new Set()))).toEqual([
      true,
      false,
    ]);
  });

  it("keeps today's rows and sentence without test importers", () => {
    const card = orphan();

    expect(card.rows).toEqual([
      { kind: "module", module: "app/fake.py", name: "fake.py", folder: "app" },
    ]);
    expect(card.sentence).toBe(
      "fake.py is imported by nothing and is not an entry point; a library can list its public API in warnings.orphan.entry_points.",
    );
  });
});

describe("isAbsent", () => {
  const card = cardOf(
    rowOf({
      evidence: {
        modules: ["a/x.py", "b/y.py", "c/z.py"],
        edges: [{ from: "a/x.py", to: "b/y.py" }],
      },
    }),
    EMPTY_CATALOG,
  );
  const folded = (id: string) => (id.startsWith("c/") ? "c" : id);
  const boxes = new Set(["a/x.py", "c"]);

  it("is true only for module rows with no box, and counts a folded folder as on the view", () => {
    expect(card.rows.map((row) => isAbsent(row, folded, boxes))).toEqual([
      false,
      true,
      false,
      false,
    ]);
  });

  it("shows it on none when every module is present and on every module row when none is", () => {
    const all = new Set(["a/x.py", "b/y.py", "c"]);

    expect(card.rows.some((row) => isAbsent(row, folded, all))).toBe(false);
    expect(
      card.rows
        .filter((row) => row.kind !== "edge")
        .every((row) => isAbsent(row, (id) => id, new Set())),
    ).toBe(true);
  });
});

describe("cardOf unused_exports test rows", () => {
  const unused = (members: { name: string; test_files?: string[] }[]) =>
    cardOf(
      rowOf({
        kind: "unused_exports",
        evidence: {
          modules: ["app/plan.py"],
          members: members.map((member) => ({
            module: "app/plan.py",
            ...member,
          })),
        },
      }),
      EMPTY_CATALOG,
    );

  it("adds one sorted test row per file with the marked names it imports", () => {
    const rows = unused([
      { name: "a", test_files: ["tests/test_b.py", "tests/test_a.py"] },
      { name: "b", test_files: ["tests/test_b.py"] },
      { name: "c" },
    ]).rows.filter((row) => row.kind === "test");

    expect(rows).toEqual([
      {
        kind: "test",
        file: "tests/test_a.py",
        name: "test_a.py",
        folder: "tests",
        names: ["a"],
      },
      {
        kind: "test",
        file: "tests/test_b.py",
        name: "test_b.py",
        folder: "tests",
        names: ["a", "b"],
      },
    ]);
  });

  it("adds no test row when nothing is marked", () => {
    expect(
      unused([{ name: "a" }]).rows.filter((row) => row.kind === "test"),
    ).toEqual([]);
  });
});

describe("cardOf private_imports", () => {
  it("has the importing file as subject and one member row per private name", () => {
    const members = [
      { module: "lib/a.py", name: "_x" },
      { module: "lib/b.py", name: "_y" },
    ];

    expect(members.length).toBeGreaterThanOrEqual(2);

    const card = cardOf(
      rowOf({
        kind: "private_imports",
        evidence: {
          modules: ["app/store.py"],
          members,
          edges: [
            {
              from: "app/store.py",
              to: "lib/a.py",
              kind: "depends",
              lines: [1],
            },
          ],
        },
      }),
      EMPTY_CATALOG,
    );

    expect([card.name, card.folder]).toEqual(["store.py", "app"]);
    expect(card.rows.map((row) => row.kind)).toEqual(["member", "member"]);
    expect(
      card.rows.map((row) => (row.kind === "member" ? row.name : "")),
    ).toEqual(["_x", "_y"]);
  });
});

describe("cardOf long_function", () => {
  it("has the function as subject and one member row", () => {
    const members = [
      {
        module: "lib/store.py",
        name: "Store.save",
        file: "lib/store.py",
        lines: [10, 43] as [number, number],
      },
    ];

    expect(members.length).toBeGreaterThan(0);

    const card = cardOf(
      rowOf({
        kind: "long_function",
        evidence: {
          modules: ["lib/store.py"],
          members,
          measures: { lines: 34, limit: 20 },
        },
      }),
      EMPTY_CATALOG,
    );

    expect(card.name).toBe("Store.save");
    expect(card.rows.map((row) => row.kind)).toEqual(["member"]);
  });
});
