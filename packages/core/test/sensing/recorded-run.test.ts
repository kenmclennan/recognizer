import { describe, expect, it } from "vitest";
import { RecordedRun } from "../../src/domain/sensing/recorded-run.value-object.js";
import type { SensorFindings, SuiteResult } from "../../src/index.js";

function document(extra: Partial<SensorFindings>): SensorFindings {
  return {
    sensor: { name: "tally", version: "1" },
    commit: "c0ffee",
    modified: false,
    settings: {},
    findings: [],
    ...extra,
  };
}

function suite(
  name: string,
  status: SuiteResult["status"],
  ran?: boolean,
): SuiteResult {
  return {
    name,
    status,
    ranAt: null,
    ...(ran === undefined ? {} : { ran }),
  };
}

describe("RecordedRun.of", () => {
  it("is_incomplete_for_a_document_with_only_stopped_set", () => {
    const stopped = document({ stopped: { measured: 1, total: 2 } });

    expect(RecordedRun.of(stopped).incomplete).toBe(true);
  });

  it("is_incomplete_for_a_partial_suite_that_ran", () => {
    const partial = document({ suites: [suite("unit", "partial", true)] });

    expect(RecordedRun.of(partial).incomplete).toBe(true);
  });

  it("is_incomplete_for_a_partial_suite_with_ran_absent", () => {
    const partial = document({ suites: [suite("unit", "partial")] });

    expect(RecordedRun.of(partial).incomplete).toBe(true);
  });

  it("is_complete_for_a_partial_suite_that_did_not_run", () => {
    const partial = document({ suites: [suite("unit", "partial", false)] });

    expect(RecordedRun.of(partial).incomplete).toBe(false);
  });

  it("is_complete_for_an_ok_suite", () => {
    const ok = document({ suites: [suite("unit", "ok", true)] });

    expect(RecordedRun.of(ok).incomplete).toBe(false);
  });

  it("is_complete_for_no_suites_and_no_stopped", () => {
    expect(RecordedRun.of(document({})).incomplete).toBe(false);
  });

  it("is_incomplete_when_only_one_of_several_suites_is_partial", () => {
    const mixed = document({
      suites: [
        suite("unit", "ok", true),
        suite("slow", "partial", true),
        suite("edge", "failed", true),
      ],
    });

    expect(RecordedRun.of(mixed).incomplete).toBe(true);
  });
});
