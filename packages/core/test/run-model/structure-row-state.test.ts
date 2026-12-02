import { describe, expect, it } from "vitest";
import { NO_CHANGES, StructureRowStates } from "../../src/index.js";

describe("structureRowStateOf", () => {
  it("is never-run with no scan", () => {
    expect(StructureRowStates.of(null).state()).toEqual({
      kind: "never-run",
    });
  });

  it("is current when nothing changed", () => {
    expect(
      StructureRowStates.of({ at: 5, changes: NO_CHANGES }).state(),
    ).toEqual({
      kind: "current",
      at: 5,
    });
  });

  it("is out-of-date and carries the files that changed", () => {
    const changes = {
      files: [{ path: "a.py", kind: "modified" as const }],
      moved: null,
    };

    expect(StructureRowStates.of({ at: 5, changes }).state()).toEqual({
      kind: "out-of-date",
      at: 5,
      changes,
    });
  });

  it("is current for a move with no files and keeps the move", () => {
    const moved = { branch: null, commit: "abc1234" };

    expect(
      StructureRowStates.of({
        at: 5,
        changes: { files: [], moved },
      }).state(),
    ).toEqual({
      kind: "current",
      at: 5,
      moved,
    });
  });

  it("is out-of-date for a move that also changed a file", () => {
    const changes = {
      files: [{ path: "a.py", kind: "added" as const }],
      moved: { branch: "main", commit: "abc1234" },
    };

    expect(StructureRowStates.of({ at: 5, changes }).state()).toEqual({
      kind: "out-of-date",
      at: 5,
      changes,
    });
  });
});
