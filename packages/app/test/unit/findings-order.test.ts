import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Finding, type SensorFindings } from "@recognizer/core";
import { describe, expect, it } from "vitest";
import { badge, findingRows, walkFindings } from "../../src/findings-order";
import { sensorFindingsFrom } from "./sensor-findings-from";

function record(
  id: string,
  kind: string,
  severity: "violation" | "warning",
  module: string,
): Finding {
  return Finding.stored({
    id,
    kind,
    severity,
    principle: "p",
    summary: `${kind} ${id}`,
    files: [module],
  });
}

function document(name: string, findings: Finding[]): SensorFindings {
  return {
    sensor: { name, version: "1" },
    commit: "c",
    modified: false,
    settings: {},
    findings,
  };
}

const docs = [
  document("structure", [
    record("h1", "orphan", "warning", "b.py"),
    record("v2", "rule-violation", "violation", "b.py"),
    record("c1", "cycle", "warning", "a.py"),
    record("v1", "rule-violation", "violation", "a.py"),
    record("v3", "rule-violation", "violation", "b.py"),
  ]),
  document("lint", [record("l1", "style", "warning", "a.py")]),
];

const rows = findingRows(docs);

describe("findingRows", () => {
  it("makes one row per record with the first evidence module and the sensor name", () => {
    expect(rows).toHaveLength(6);
    expect(rows.find((row) => row.id === "l1")).toMatchObject({
      module: "a.py",
      sensor: "lint",
      severity: "warning",
    });
  });
  const srcUrl = new URL("../../src/index.ts", import.meta.url).href;

  it("reads the committed structure example as four rows, rule violation first", () => {
    const text = readFileSync(
      fileURLToPath(
        new URL(
          "../../../schema/findings-examples/valid/structure.json",
          srcUrl,
        ),
      ),
      "utf8",
    );
    const real = findingRows([sensorFindingsFrom(JSON.parse(text))]);

    expect(real.map((row) => row.kind)).toEqual([
      "rule-violation",
      "cycle",
      "orphan",
      "orphan",
    ]);
  });
});

describe("walkFindings", () => {
  const order = findingRows([
    document("structure", [
      record("v1", "rule-violation", "violation", "a.py"),
      record("v2", "rule-violation", "violation", "b.py"),
      record("v3", "rule-violation", "violation", "b.py"),
      record("c1", "cycle", "warning", "a.py"),
      record("h1", "orphan", "warning", "b.py"),
    ]),
    document("lint", [record("l1", "style", "warning", "a.py")]),
  ]);

  it("starts at the first or last from no selection", () => {
    expect(walkFindings(order, null, 1)).toBe("v1");
    expect(walkFindings(order, null, -1)).toBe("l1");
  });

  it("walks forward and backward in display order", () => {
    expect(walkFindings(order, "v1", 1)).toBe("v2");
    expect(walkFindings(order, "v2", -1)).toBe("v1");
  });

  it("clamps at both ends", () => {
    expect(walkFindings(order, order.at(-1)?.id ?? null, 1)).toBe("l1");
    expect(walkFindings(order, "c1", 1)).toBe("h1");
    expect(walkFindings(order, "h1", 1)).toBe("l1");
    expect(walkFindings(order, "l1", 1)).toBe("l1");
    expect(walkFindings(order, "v1", -1)).toBe("v1");
  });

  it("returns the active id for an empty list and restarts from a hidden id", () => {
    expect(walkFindings([], "v1", 1)).toBe("v1");
    expect(walkFindings([], null, 1)).toBeNull();
    expect(walkFindings(order, "gone", 1)).toBe("v1");
  });
});

describe("badge", () => {
  it("counts violations in red, shows a bare amber dot for warnings only and nothing at zero", () => {
    expect(badge({ count: 0, violations: 0, level: "none" })).toEqual({
      count: 0,
      tone: "none",
    });
    expect(badge({ count: 3, violations: 0, level: "warning" })).toEqual({
      count: 0,
      tone: "amber",
    });
    expect(badge({ count: 5, violations: 2, level: "violation" })).toEqual({
      count: 2,
      tone: "red",
    });
  });
});
