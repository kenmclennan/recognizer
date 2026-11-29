import type { RunEntry, RunRecord } from "@recognizer/core";
import { describe, expect, it } from "vitest";
import { runDocumentOf } from "../src/adapters/filesystem/run-record-translator.js";
import { validateRunRecord } from "../src/log-document.js";

function entry(changes: Partial<RunEntry> = {}): RunEntry {
  return {
    name: "crap",
    command: ["recognizer-sense-crap"],
    status: 0,
    outcome: "ok",
    duration_ms: 3,
    stderr: "",
    ...changes,
  };
}

function phased(analysisMs?: number): RunRecord {
  return {
    log_version: 1,
    kind: "scan",
    started: "2026-11-02T09:30:00.120Z",
    finished: "2026-11-02T09:30:01.000Z",
    by: "ken",
    arguments: ["scan"],
    outcome: "ok",
    exit: 0,
    phases: [
      { phase: "extract", entries: [entry()] },
      { phase: "analysis", entries: [], duration_ms: 4 },
    ],
    ...(analysisMs === undefined ? {} : { analysis_ms: analysisMs }),
  };
}

describe("runDocumentOf", () => {
  it("maps the analysis phase to structure and analysis_ms to structure_ms", () => {
    const document = runDocumentOf(phased(9));

    expect(document.phases?.map((phase) => phase.phase)).toEqual([
      "extract",
      "structure",
    ]);
    expect(document.structure_ms).toBe(9);
    expect(document).not.toHaveProperty("analysis_ms");
  });

  it("leaves other phases and a record without a duration alone", () => {
    const document = runDocumentOf(phased());

    expect(document.phases?.[0]).toEqual({
      phase: "extract",
      entries: [entry()],
    });
    expect(document).not.toHaveProperty("structure_ms");
  });

  it("writes an entry's diagnosis as the plain document", () => {
    const document = runDocumentOf({
      ...phased(),
      phases: undefined,
      entries: [
        entry({
          outcome: "failed",
          reason: "failed",
          diagnosis: {
            code: "tests-failed",
            line: "tests failed",
            failing: { count: 2, names: ["a", "b"] },
          },
        }),
      ],
    });

    expect(
      JSON.parse(JSON.stringify(document.entries?.[0]?.diagnosis)),
    ).toStrictEqual({
      code: "tests-failed",
      line: "tests failed",
      failing: { count: 2, names: ["a", "b"] },
    });
  });

  it("validates a record with every optional entry field populated", () => {
    const document = runDocumentOf({
      ...phased(),
      phases: undefined,
      outcome: "failed",
      exit: 1,
      entries: [
        entry({
          outcome: "failed",
          status: 1,
          reason: "failed",
          stderr: "oops",
          stderr_truncated: true,
          modules: 3,
          fixed_ms: 12,
          incomplete: true,
          work: { unit: "mutants", performed: 4 },
          suites: [{ name: "unit", duration_ms: 7 }],
          diagnosis: {
            code: "tests-failed",
            line: "tests failed",
            failing: { count: 1, names: ["a"] },
          },
        }),
      ],
    });

    expect(() => validateRunRecord(document)).not.toThrow();
  });
});
