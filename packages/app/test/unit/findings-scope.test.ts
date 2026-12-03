import {
  Finding,
  FindingGrouping,
  FindingsTally,
  type SensorFindings,
} from "@recognizer/core";
import { describe, expect, it } from "vitest";
import { findingRows } from "../../src/findings-order";
import { scopeCaption, scopedRows, scopeOf } from "../../src/findings-scope";
import { structureCatalog } from "../fixtures";

function record(
  id: string,
  kind: string,
  modules: string[],
  severity: "violation" | "warning" = "warning",
): Finding {
  return Finding.stored({
    id,
    kind,
    severity,
    principle: "p",
    summary: id,
    files: modules,
  });
}

function rowsOf(findings: Finding[], sensor = "structure") {
  const document: SensorFindings = {
    sensor: { name: sensor, version: "1" },
    commit: "c",
    modified: false,
    settings: {},
    findings,
  };

  return findingRows([document]);
}

const view = scopeOf(["app/a.py", "app/b.py", "lib/c.py"]);

describe("which findings a view of three modules shows", () => {
  const rows = rowsOf([
    record("orphan:a", "orphan", ["app/a.py"]),
    record("orphan:z", "orphan", ["other/z.py"]),
    record("cycle:a,z", "cycle", ["other/y.py", "app/b.py"]),
    record("cycle:y,z", "cycle", ["other/y.py", "other/z.py"]),
  ]);

  it("keeps a finding about a module on the canvas", () => {
    expect(scopedRows(rows, view).map((row) => row.id)).toContain("orphan:a");
  });

  it("drops a finding about a module off the canvas", () => {
    expect(scopedRows(rows, view).map((row) => row.id)).not.toContain(
      "orphan:z",
    );
  });

  it("keeps a cycle when any one of its modules is on the canvas", () => {
    const ids = scopedRows(rows, view).map((row) => row.id);

    expect(ids).toContain("cycle:a,z");
    expect(ids).not.toContain("cycle:y,z");
  });

  it("shows nothing when no module is on the canvas", () => {
    expect(scopedRows(rows, scopeOf([]))).toEqual([]);
  });
});

describe("counts over the shown findings only", () => {
  const rows = rowsOf([
    record("rule-violation:a", "rule-violation", ["app/a.py"], "violation"),
    record("orphan:a", "orphan", ["app/b.py"]),
    record("orphan:z", "orphan", ["other/z.py"]),
    record("orphan:y", "orphan", ["other/z.py"]),
  ]);
  const shown = scopedRows(rows, view);

  it("counts the header over the shown findings", () => {
    expect(new FindingsTally(rows).header()).toBe("1 violation, 3 warnings");
    expect(new FindingsTally(shown).header()).toBe("1 violation, 1 warning");
  });

  it("counts each group over the shown findings and hides an emptied group", () => {
    expect(
      new FindingGrouping(structureCatalog())
        .groupsOf(shown)
        .map((group) => [group.name, group.rows.length]),
    ).toEqual([
      ["Breaks the policy", 1],
      ["Orphan", 1],
    ]);
  });
});

describe("scopeCaption", () => {
  it("names the view and counts its modules", () => {
    expect(scopeCaption("engine-loop", 28)).toBe("engine-loop, 28");
    expect(scopeCaption(null, 1)).toBe("This canvas, 1");
  });
});
