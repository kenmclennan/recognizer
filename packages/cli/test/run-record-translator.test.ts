import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { RunEntry, RunRecord } from "@recognizer/core";
import { describe, expect, it } from "vitest";
import {
  runDocumentOf,
  runDomainOf,
} from "../src/adapters/filesystem/run-record-translator.js";
import { validateRunRecord } from "../src/log-document.js";
import type {
  RunPhase as DocumentRunPhase,
  RunRecord as DocumentRunRecord,
} from "../src/run-log.js";
import { REPO } from "./helpers.js";

const VALID_EXAMPLES = join(REPO, "schema/log-examples/valid");

function example(name: string): DocumentRunRecord {
  return validateRunRecord(
    JSON.parse(readFileSync(join(VALID_EXAMPLES, name), "utf8")),
  );
}

const LEGACY_STRUCTURE_PHASE: DocumentRunPhase = {
  phase: "structure",
  entries: [
    {
      name: "structure",
      command: [],
      status: null,
      outcome: "failed",
      duration_ms: 5,
      stderr: "",
    },
  ],
  duration_ms: 5,
};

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

function phased(): RunRecord {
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
      { phase: "sense", entries: [], duration_ms: 4 },
    ],
  };
}

describe("runDocumentOf", () => {
  it("writes each phase under its own name", () => {
    const document = runDocumentOf(phased());

    expect(document.phases?.map((phase) => phase.phase)).toEqual([
      "extract",
      "sense",
    ]);
    expect(document).not.toHaveProperty("structure_ms");
  });

  it("leaves other phases alone and writes no structure_ms", () => {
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

describe("runDomainOf", () => {
  it("runDomainOf round-trips every valid log example but a legacy structure_ms", () => {
    const files = readdirSync(VALID_EXAMPLES);

    expect(files).toHaveLength(22);

    const documents = files.map((file) =>
      validateRunRecord(
        JSON.parse(readFileSync(join(VALID_EXAMPLES, file), "utf8")),
      ),
    );

    expect(
      documents.filter((document) => document.structure_ms !== undefined),
    ).toHaveLength(1);

    for (const document of documents) {
      const { structure_ms: _structureMs, ...expected } = document;

      expect(runDocumentOf(runDomainOf(document))).toEqual(expected);
    }
  });

  it("runDomainOf drops a legacy structure_ms", () => {
    const document = validateRunRecord(
      JSON.parse(
        readFileSync(join(VALID_EXAMPLES, "scan-phases-timed.json"), "utf8"),
      ),
    );

    expect(document.structure_ms).toBe(1800);
    expect(Object.keys(runDomainOf(document))).toEqual([
      "log_version",
      "kind",
      "started",
      "finished",
      "by",
      "arguments",
      "outcome",
      "exit",
      "phases",
    ]);
  });

  it("runDomainOf drops a legacy structure phase", () => {
    const original = example("scan-phases-timed.json");
    const [extract, ...rest] = original.phases ?? [];
    const document = validateRunRecord({
      ...original,
      phases: [extract, LEGACY_STRUCTURE_PHASE, ...rest],
    });

    expect(document.phases?.map((phase) => phase.phase)).toEqual([
      "extract",
      "structure",
      "describe",
      "sense",
    ]);

    const domain = runDomainOf(document);

    expect(domain.phases?.map((phase) => phase.phase)).toEqual([
      "extract",
      "describe",
      "sense",
    ]);
    expect(domain.phases).toEqual(runDomainOf(original).phases);
  });

  it("runDomainOf reads a record that held only a structure phase with an empty phase list", () => {
    const document = validateRunRecord({
      ...example("scan-phases-ok.json"),
      phases: [LEGACY_STRUCTURE_PHASE],
    });

    expect(runDomainOf(document).phases).toEqual([]);
  });
});
