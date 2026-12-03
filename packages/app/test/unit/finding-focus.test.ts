import { describe, expect, it } from "vitest";
import { keepsFocus } from "../../src/finding-focus";
import { findingRows } from "../../src/findings-order";
import { findingFrom } from "./sensor-findings-from";

const violation = findingFrom({
  id: "v",
  kind: "rule-violation",
  severity: "violation",
  principle: "dependency-inversion-principle",
  summary: "depends on b.py",
  evidence: {
    modules: ["a.py"],
    edges: [{ from: "a.py", to: "b.py", kind: "depends", lines: [4, 12] }],
  },
});

const cycle = findingFrom({
  id: "c",
  kind: "cycle",
  severity: "warning",
  principle: "levelization",
  summary: "cycle of 2",
  fix_pattern: "break-cycle",
  evidence: {
    modules: ["a.py", "b.py"],
    edges: [
      { from: "a.py", to: "b.py", kind: "depends" },
      { from: "b.py", to: "a.py", kind: "depends" },
    ],
  },
});

const sameBox = (id: string) => id;

describe("keepsFocus", () => {
  it("keeps it for the finding's module, an evidence module and an edge end", () => {
    expect(keepsFocus({ kind: "module", id: "a.py" }, violation, sameBox)).toBe(
      true,
    );
    expect(keepsFocus({ kind: "module", id: "b.py" }, cycle, sameBox)).toBe(
      true,
    );
    expect(keepsFocus({ kind: "module", id: "b.py" }, violation, sameBox)).toBe(
      true,
    );
  });

  it("drops it for a module outside, an edge and no selection", () => {
    expect(keepsFocus({ kind: "module", id: "z.py" }, violation, sameBox)).toBe(
      false,
    );
    expect(
      keepsFocus({ kind: "edge", id: "a.py>b.py" }, violation, sameBox),
    ).toBe(false);
    expect(keepsFocus(null, violation, sameBox)).toBe(false);
  });

  it("keeps it for a folded folder's box that holds an evidence module", () => {
    const boxFor = (id: string) => (id.startsWith("src/") ? "src" : id);

    expect(
      keepsFocus(
        { kind: "folder", id: "src" },
        violation.with({ files: ["src/a.py"], dependencies: [] }),
        boxFor,
      ),
    ).toBe(true);
  });
});

describe("a finding with no module", () => {
  const lint = findingFrom({
    id: "lint:whole-repository",
    kind: "lint",
    severity: "warning",
    principle: "tidy",
    summary: "the repository has a lint problem",
    evidence: { modules: [] },
  });

  it("makes a row with an empty module", () => {
    const [row] = findingRows([
      {
        sensor: { name: "structure", version: "2" },
        commit: "c",
        modified: false,
        settings: {},
        findings: [lint],
      },
    ]);

    expect(row?.module).toBe("");
  });
});
