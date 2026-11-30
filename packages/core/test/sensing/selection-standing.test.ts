import { describe, expect, it } from "vitest";
import {
  emptySelectionStandings,
  Finding,
  type ModuleStanding,
  selectionStandings,
} from "../../src/index.js";

function note(severity: "violation" | "warning", text = "t") {
  return { severity, text, why: "w" };
}

function record(
  id: string,
  severity: "violation" | "warning",
  files: string[],
) {
  return Finding.stored({
    id,
    kind: "crap",
    severity,
    principle: "p",
    summary: id,
    files,
  });
}

function standing(...notes: ReturnType<typeof note>[]): ModuleStanding {
  return { disc: "amber", findings: notes };
}

describe("selectionStandings per module", () => {
  it("counts notes, violations and the level, and omits a module with none", () => {
    const result = selectionStandings({
      modules: ["a.py", "b.py", "c.py"],
      standings: {
        "a.py": standing(note("violation"), note("warning")),
        "b.py": standing(note("warning")),
        "c.py": { disc: "green", findings: [] },
      },
      visible: [],
    });

    expect(result.byPath["a.py"]).toEqual({
      count: 2,
      violations: 1,
      level: "violation",
    });
    expect(result.byPath["b.py"]).toEqual({
      count: 1,
      violations: 0,
      level: "warning",
    });
    expect(result.byPath["c.py"]).toBeUndefined();
  });

  it("gives no entry for a module that is not in the structure", () => {
    const result = selectionStandings({
      modules: ["a/x.py"],
      standings: { "ghost/y.py": standing(note("violation")) },
      visible: [],
    });

    expect(result.byPath).toEqual({});
  });
});

describe("selectionStandings per folder", () => {
  const modules = ["a/x.py", "a/b/y.py", "c/z.py"];

  it("rolls the notes of every module under a folder into it", () => {
    const result = selectionStandings({
      modules,
      standings: {
        "a/x.py": standing(note("violation")),
        "a/b/y.py": standing(note("warning")),
      },
      visible: [],
    });

    expect(Object.keys(result.byPath).length).toBeGreaterThan(0);
    expect(result.byPath.a).toEqual({
      count: 2,
      violations: 1,
      level: "violation",
    });
    expect(result.byPath["a/b"]).toEqual({
      count: 1,
      violations: 0,
      level: "warning",
    });
    expect(result.byPath.c).toBeUndefined();
  });

  it("counts only modules with notes and omits a folder whose modules have none", () => {
    const result = selectionStandings({
      modules: ["a/x.py", "a/y.py", "c/z.py"],
      standings: {
        "a/x.py": standing(note("warning")),
        "a/y.py": { disc: "green", findings: [] },
      },
      visible: [],
    });

    expect(result.byPath.a?.count).toBe(1);
    expect(result.byPath.c).toBeUndefined();
  });

  it("counts a record listing two modules once in the repository and once per module above", () => {
    const shared = record("shared", "warning", ["a/x.py", "a/b/y.py"]);
    const result = selectionStandings({
      modules,
      standings: {
        "a/x.py": standing(note("warning")),
        "a/b/y.py": standing(note("warning")),
      },
      visible: [[shared]],
    });

    expect(result.byPath.a?.count).toBe(2);
    expect(result.repository.count).toBe(1);
  });
});

describe("selectionStandings for the repository", () => {
  it("is zero over no records", () => {
    const result = selectionStandings({
      modules: [],
      standings: {},
      visible: [[], []],
    });

    expect(result.repository).toEqual({
      count: 0,
      violations: 0,
      level: "none",
    });
    expect(result.byPath).toEqual({});
  });

  it("is a warning level over only warnings", () => {
    const result = selectionStandings({
      modules: [],
      standings: {},
      visible: [[record("a", "warning", []), record("b", "warning", [])]],
    });

    expect(result.repository).toEqual({
      count: 2,
      violations: 0,
      level: "warning",
    });
  });
});

describe("emptySelectionStandings", () => {
  it("returns an equal, independent value on each call", () => {
    const first = emptySelectionStandings();

    first.byPath.x = { count: 1, violations: 0, level: "warning" };
    first.repository.count = 9;

    expect(emptySelectionStandings()).toEqual({
      repository: { count: 0, violations: 0, level: "none" },
      byPath: {},
    });
  });
});
