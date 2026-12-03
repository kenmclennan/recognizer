import { describe, expect, it } from "vitest";
import {
  type DeclaredMetric,
  type PluginEvent,
  ResultAccumulator,
  type RunScope,
} from "../../src/index.js";

const METRICS: DeclaredMetric[] = [
  { name: "crap", type: "number", granularity: "member", bad: "high" },
  { name: "coverage", type: "ratio", granularity: "member", bad: "low" },
];

const COMMIT = "a".repeat(40);

function finding(id: string, summary = "risky"): Record<string, unknown> {
  return {
    id,
    kind: "crap",
    severity: "warning",
    principle: "change-risk-anti-patterns",
    summary,
    evidence: { modules: ["a.py"] },
  };
}

function accumulator(
  scope: RunScope = { kind: "working-tree" },
): ResultAccumulator {
  return ResultAccumulator.of({
    name: "crap",
    version: "1",
    metrics: METRICS,
    commit: COMMIT,
    scope,
  });
}

const START: PluginEvent = { event: "start", total: 5, unit: "functions" };

const SETTLED: PluginEvent = {
  event: "settled",
  modified: false,
  settings: { threshold: 30 },
  counts: { measured: 2, total: 2 },
};

function refusedOne(held: ResultAccumulator): string {
  expect(held.refused()).toBe(1);

  return held.firstReason() as string;
}

describe("result accumulator", () => {
  it("a_result_replaces_a_finding_with_the_same_id", () => {
    let held = accumulator();

    held = held.take(START);
    held = held.take({
      event: "result",
      findings: [finding("crap:a", "first")],
    });
    held = held.take({
      event: "result",
      findings: [finding("crap:a", "second")],
    });
    held = held.take(SETTLED);

    const { findings } = held.complete({ modified: true }).document;

    expect(findings).toHaveLength(1);
    expect(findings[0]?.summary).toBe("second");
  });

  it("an_overlay_value_replaces_the_same_metric_and_id", () => {
    let held = accumulator();

    held = held.take(START);
    held = held.take({
      event: "result",
      overlay: { crap: { "a::f": 1, "a::g": 2 } },
    });
    held = held.take({ event: "result", overlay: { crap: { "a::f": 9 } } });
    held = held.take(SETTLED);

    expect(held.complete({ modified: true }).overlay?.values).toEqual({
      crap: { "a::f": 9, "a::g": 2 },
    });
  });

  it("a_settled_document_carries_the_facts_it_reported", () => {
    let held = accumulator();

    held = held.take(START);
    held = held.take({ event: "result", findings: [finding("crap:a")] });
    held = held.take(SETTLED);

    const { document } = held.complete({ modified: true });

    expect(document.modified).toBe(false);
    expect(document.settings).toEqual({ threshold: 30 });
    expect(document.counts).toEqual({ measured: 2, total: 2 });
    expect(document.commit).toBe(COMMIT);
    expect(document.sensor).toEqual({ name: "crap", version: "1" });
    expect(document.partial).toBeUndefined();
  });

  it("a_settled_unmeasured_parts_reaches_the_rendered_document", () => {
    let held = accumulator();
    const parts = [{ part: "p", reason: "r" }];

    held = held.take(START);
    held = held.take({ event: "result", findings: [finding("crap:a")] });
    held = held.take({ ...SETTLED, unmeasured_parts: parts });

    expect(held.complete({ modified: true }).document.unmeasured_parts).toEqual(
      parts,
    );
  });

  it("a_settled_event_without_unmeasured_parts_renders_none", () => {
    let held = accumulator();

    held = held.take(START);
    held = held.take({ event: "result", findings: [finding("crap:a")] });
    held = held.take(SETTLED);

    const { document } = held.complete({ modified: true });

    expect("unmeasured_parts" in document).toBe(false);
  });

  it("an_undeclared_metric_is_refused", () => {
    let held = accumulator();

    held = held.take(START);

    held = held.take({ event: "result", overlay: { churn: { "a::f": 1 } } });

    expect(refusedOne(held)).toContain("undeclared metric");
  });

  it("a_value_out_of_its_metrics_range_is_refused", () => {
    let held = accumulator();

    held = held.take(START);
    held = held.take({
      event: "result",
      overlay: { coverage: { "a::f": 1.5 } },
    });

    expect(refusedOne(held)).toContain("overlay coverage");
    expect(held.hasResults()).toBe(false);
  });

  it("a_commit_document_with_modified_true_is_refused", () => {
    let held = accumulator({ kind: "commit", commit: COMMIT });

    held = held.take(START);
    held = held.take({ ...SETTLED, modified: true } as PluginEvent);

    expect(refusedOne(held)).toContain("cannot be modified");
    expect(held.hasSettled()).toBe(false);
  });

  it("findings_are_ordered_by_id", () => {
    let held = accumulator();

    held = held.take(START);
    held = held.take({
      event: "result",
      findings: [
        finding("crap:app/risk.py::classify"),
        finding("coverage:app/risk.py::classify"),
      ],
    });
    held = held.take(SETTLED);

    expect(
      held.complete({ modified: true }).document.findings.map(({ id }) => id),
    ).toEqual(["coverage:app/risk.py::classify", "crap:app/risk.py::classify"]);
  });

  it("an_unsettled_tail_is_closed_as_partial_from_the_last_progress", () => {
    let held = accumulator();

    held = held.take(START);
    held = held.take({
      event: "progress",
      done: 3,
      total: 7,
      unit: "functions",
    });
    held = held.take({ event: "result", findings: [finding("crap:a")] });

    expect(held.hasUnsettledTail()).toBe(true);
    expect(held.demoted({ modified: true }).document.partial).toEqual({
      measured: 3,
      total: 7,
    });
  });

  it("an_unsettled_tail_with_no_progress_uses_the_start_total_and_zero", () => {
    let held = accumulator();

    held = held.take(START);
    held = held.take({ event: "result", findings: [finding("crap:a")] });

    expect(held.demoted({ modified: true }).document.partial).toEqual({
      measured: 0,
      total: 5,
    });
  });

  it("a_result_after_settled_joins_the_next_document", () => {
    let held = accumulator();

    held = held.take(START);
    held = held.take({ event: "result", findings: [finding("crap:a")] });
    held = held.take(SETTLED);

    expect(held.hasUnsettledTail()).toBe(false);

    held = held.take({ event: "result", findings: [finding("crap:b")] });

    expect(held.hasUnsettledTail()).toBe(true);
    expect(
      held.demoted({ modified: true }).document.findings.map(({ id }) => id),
    ).toEqual(["crap:a", "crap:b"]);

    held = held.take(SETTLED);

    expect(held.hasUnsettledTail()).toBe(false);
  });

  it("a_refused_result_leaves_the_accepted_ones", () => {
    let held = accumulator();

    held = held.take(START);
    held = held.take({ event: "result", findings: [finding("crap:a")] });
    held = held.take({
      event: "result",
      findings: [finding("crap:bad")],
      overlay: { churn: { x: 1 } },
    });
    held = held.take({ event: "result", findings: [finding("crap:c")] });
    held = held.take(SETTLED);

    expect(
      held.complete({ modified: true }).document.findings.map(({ id }) => id),
    ).toEqual(["crap:a", "crap:c"]);
    expect(held.refused()).toBe(1);
  });

  it("refuses a folder-metric result keyed by a member id", () => {
    let held = ResultAccumulator.of({
      name: "structural",
      version: "1",
      metrics: [
        {
          name: "folder_modules",
          type: "count",
          granularity: "folder",
          bad: "low",
        },
      ],
      commit: COMMIT,
      scope: { kind: "working-tree" },
    });

    held = held.take(START);
    held = held.take({
      event: "result",
      overlay: { folder_modules: { src: 1, "src/a.ts::f": 2, ".": 3 } },
    });
    held = held.take({
      event: "result",
      overlay: { folder_modules: { src: 1, ".": 3 } },
    });
    held = held.take(SETTLED);

    expect(held.refused()).toBe(1);
    expect(held.complete({ modified: false }).overlay?.values).toEqual({
      folder_modules: { ".": 3, src: 1 },
    });
  });

  it("a_finding_with_an_empty_id_is_refused", () => {
    let held = accumulator();

    held = held.take(START);
    held = held.take({ event: "result", findings: [finding("")] });

    expect(refusedOne(held)).toContain("empty id");
    expect(held.hasResults()).toBe(false);
  });
});
