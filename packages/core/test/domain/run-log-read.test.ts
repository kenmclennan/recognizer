import { describe, expect, it } from "vitest";
import {
  isHistoryFileName,
  type RunRecord,
  runIdsOf,
  runListingOf,
} from "../../src/index.js";

function record(changes: Partial<RunRecord> = {}): RunRecord {
  return {
    log_version: 1,
    kind: "scan",
    started: "2026-11-02T09:30:00.120Z",
    finished: "2026-11-02T09:30:01.000Z",
    by: "ken",
    arguments: [],
    outcome: "ok",
    exit: 0,
    ...changes,
  };
}

function entry(name: string, outcome: "ok" | "failed") {
  return {
    name,
    command: [],
    status: outcome === "ok" ? 0 : 1,
    outcome,
    duration_ms: 1,
    stderr: "",
  };
}

describe("run-log-read", () => {
  it("isHistoryFileName accepts scan and sense names only", () => {
    expect(isHistoryFileName("20261102T090000000Z-scan.json")).toBe(true);
    expect(isHistoryFileName("20261102T090000000Z-sense.json")).toBe(true);
    expect(isHistoryFileName("20261102T090000000Z-describe.json")).toBe(false);
    expect(isHistoryFileName("20261102T090000000Z-setup.json")).toBe(false);
    expect(isHistoryFileName("20261102T090000000Z-measure.json")).toBe(false);
    expect(isHistoryFileName("20261102T090000000Z-scan.json.tmp")).toBe(false);
    expect(isHistoryFileName("x-scan.json")).toBe(false);
  });

  it("runIdsOf sorts newest first and filters by kind", () => {
    const names = [
      "20261102T090000100Z-scan.json",
      "20261102T090000300Z-sense.json",
      "20261102T090000200Z-scan.json",
      "notes.txt",
    ];

    expect(runIdsOf(names)).toEqual([
      "20261102T090000300Z-sense",
      "20261102T090000200Z-scan",
      "20261102T090000100Z-scan",
    ]);
    expect(runIdsOf(names, "scan")).toEqual([
      "20261102T090000200Z-scan",
      "20261102T090000100Z-scan",
    ]);
  });

  it("runListingOf counts entries and failures across phases", () => {
    const phased = record({
      outcome: "failed",
      exit: 1,
      phases: [
        { phase: "extract", entries: [entry("a", "ok")] },
        {
          phase: "sense",
          entries: [entry("b", "failed"), entry("c", "ok")],
        },
      ],
    });

    expect(runListingOf("id", phased)).toMatchObject({
      id: "id",
      kind: "scan",
      entries: 3,
      failed: 1,
    });

    const flat = record({ entries: [entry("a", "failed")] });

    expect(runListingOf("id", flat)).toMatchObject({ entries: 1, failed: 1 });
  });
});
