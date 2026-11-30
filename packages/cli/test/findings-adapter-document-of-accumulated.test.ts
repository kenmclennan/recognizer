import type { AccumulatedDocument } from "@recognizer/core";
import { describe, expect, it } from "vitest";
import { FindingsAdapter } from "../src/adapters/filesystem/findings-adapter.js";
import { nodeIo } from "../src/cli.js";

function accumulated(extra: Record<string, unknown> = {}): AccumulatedDocument {
  return {
    findings_version: 2,
    sensor: { name: "quick", version: "1" },
    commit: "abc123",
    modified: false,
    settings: {},
    findings: [],
    ...extra,
  };
}

const HASH = "a".repeat(64);

const EXPECTED = { name: "quick", commit: "abc123" };

describe("FindingsAdapter.documentOfAccumulated", () => {
  it("returns_the_facts_of_a_valid_document", () => {
    const adapter = new FindingsAdapter(nodeIo());
    const document = adapter.documentOfAccumulated(
      accumulated({
        stopped: { measured: 1, total: 2 },
        partial: { measured: 1, total: 2 },
        suites: [
          {
            name: "unit",
            status: "partial",
            ran_at: "2026-01-01T00:00:00Z",
            ran: true,
          },
        ],
        work: { unit: "functions", performed: 3, reused: 1 },
        inputs: { "a.py": HASH },
        diagnosis: { code: "tool-missing", line: "tool missing" },
      }),
      EXPECTED,
    );

    expect(document).toMatchObject({
      sensor: { name: "quick" },
      commit: "abc123",
      stopped: { measured: 1, total: 2 },
      partial: { measured: 1, total: 2 },
      suites: [{ name: "unit", status: "partial", ran: true }],
      work: { unit: "functions", performed: 3, reused: 1 },
      inputs: { "a.py": HASH },
      diagnosis: { code: "tool-missing", line: "tool missing" },
    });
  });

  it("refuses_a_document_for_another_sensor", () => {
    const adapter = new FindingsAdapter(nodeIo());

    expect(() =>
      adapter.documentOfAccumulated(accumulated(), {
        ...EXPECTED,
        name: "other",
      }),
    ).toThrow();
  });

  it("refuses_a_document_for_another_commit", () => {
    const adapter = new FindingsAdapter(nodeIo());

    expect(() =>
      adapter.documentOfAccumulated(accumulated(), {
        ...EXPECTED,
        commit: "def456",
      }),
    ).toThrow();
  });
});
