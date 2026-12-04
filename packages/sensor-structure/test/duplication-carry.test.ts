import type { SensorFindings } from "@recognizer/core";
import { DEFAULT_DUPLICATION_SETTINGS, Finding } from "@recognizer/core";
import { describe, expect, it } from "vitest";
import { FindingsCarry } from "../src/domain/measurement/duplication/findings-carry.value-object.js";
import { MeasuredMetrics } from "../src/domain/measurement/duplication/measured-metrics.value-object.js";
import {
  DEFAULT_STRUCTURE_SETTINGS,
  type StructureSettings,
} from "../src/domain/measurement/structure/structure-settings.value-object.js";

const SETTINGS: StructureSettings = DEFAULT_STRUCTURE_SETTINGS;

function duplicate(id: string): Finding {
  return Finding.stored({
    id,
    kind: "duplication",
    severity: "warning",
    principle: "dont-repeat-yourself",
    summary: id,
    files: ["a.py"],
  });
}

function document(overrides: Partial<SensorFindings> = {}): SensorFindings {
  return {
    sensor: { name: "structure", version: "18" },
    commit: "c1",
    modified: false,
    settings: { entry_points: [] },
    findings: [],
    inputs: { "a.py": "1", "b.py": "2" },
    ...overrides,
  };
}

function stored(overrides: Partial<SensorFindings> = {}): SensorFindings {
  return document({
    settings: { entry_points: [], duplication: { ...SETTINGS.duplication } },
    findings: [duplicate("duplication:a"), duplicate("duplication:b")],
    ...overrides,
  });
}

describe("FindingsCarry duplication", () => {
  it("copies the stored duplication when commit, settings and inputs are equal", () => {
    const carried = new FindingsCarry(SETTINGS).carried(stored(), document());

    expect(carried.findings.map((one) => one.id)).toEqual([
      "duplication:a",
      "duplication:b",
    ]);
    expect(carried.findings.length).toBeGreaterThan(0);
    expect(carried.settings.duplication).toEqual(SETTINGS.duplication);
  });

  it("copies nothing and records nothing when one module hash differs", () => {
    const carried = new FindingsCarry(SETTINGS).carried(
      stored({ inputs: { "a.py": "1", "b.py": "changed" } }),
      document(),
    );

    expect(carried.findings).toEqual([]);
    expect(carried.settings.duplication).toBeUndefined();
  });

  it("copies nothing when the settings differ", () => {
    const carried = new FindingsCarry(SETTINGS).carried(
      stored({
        settings: {
          entry_points: [],
          entry_annotations: [],
          duplication: { ...SETTINGS.duplication, threshold: 0.9 },
        },
      }),
      document(),
    );

    expect(carried.findings).toEqual([]);
    expect(carried.settings.duplication).toBeUndefined();
  });

  it("copies nothing when the commit differs", () => {
    const carried = new FindingsCarry(SETTINGS).carried(
      stored({ commit: "c0" }),
      document(),
    );

    expect(carried.findings).toEqual([]);
  });

  it("copies nothing when there is no stored document", () => {
    const carried = new FindingsCarry(SETTINGS).carried(null, document());

    expect(carried.findings).toEqual([]);
    expect(carried.settings.duplication).toBeUndefined();
  });

  it("copies nothing while duplication is switched off", () => {
    const carried = new FindingsCarry({
      ...SETTINGS,
      duplication: false,
    }).carried(stored(), document());

    expect(carried.findings).toEqual([]);
  });
});

function complexityFinding(id: string): Finding {
  return Finding.stored({
    id,
    kind: "complexity",
    severity: "warning",
    principle: "cyclomatic-complexity-limit",
    summary: id,
    files: ["a.py"],
  });
}

function storedBoth(limit: number | null = 10): SensorFindings {
  return stored({
    settings: {
      entry_points: [],
      duplication: { ...SETTINGS.duplication },
      ...(limit === null ? {} : { complexity_limit: limit }),
    },
    findings: [
      duplicate("duplication:a"),
      complexityFinding("complexity:a.py::f"),
    ],
  });
}

describe("FindingsCarry complexity", () => {
  it("carries stored complexity when commit, inputs and limit match", () => {
    const carried = new FindingsCarry(SETTINGS).carried(
      storedBoth(),
      document(),
    );

    expect(carried.findings.map((one) => one.id)).toEqual([
      "duplication:a",
      "complexity:a.py::f",
    ]);
    expect(carried.settings.complexity_limit).toBe(10);
    expect(new MeasuredMetrics(carried).complexityUnmeasured(SETTINGS)).toBe(
      false,
    );
  });

  it("does not carry complexity judged against another limit", () => {
    const carried = new FindingsCarry(SETTINGS).carried(
      storedBoth(15),
      document(),
    );

    expect(carried.findings.map((one) => one.id)).toEqual(["duplication:a"]);
    expect(new MeasuredMetrics(carried).complexityUnmeasured(SETTINGS)).toBe(
      true,
    );
  });

  it("does not carry complexity when the stored document records no limit", () => {
    const carried = new FindingsCarry(SETTINGS).carried(
      storedBoth(null),
      document(),
    );

    expect(carried.findings.map((one) => one.id)).toEqual(["duplication:a"]);
    expect(new MeasuredMetrics(carried).complexityUnmeasured(SETTINGS)).toBe(
      true,
    );
  });

  it("does not carry complexity when the commit or inputs differ", () => {
    expect(
      new FindingsCarry(SETTINGS).carried(
        storedBoth(),
        document({ commit: "c2" }),
      ).findings,
    ).toEqual([]);
    expect(
      new FindingsCarry(SETTINGS).carried(
        storedBoth(),
        document({ inputs: { "a.py": "9" } }),
      ).findings,
    ).toEqual([]);
  });

  it("carries complexity while duplication is not carried", () => {
    const carried = new FindingsCarry({
      ...SETTINGS,
      duplication: { ...DEFAULT_DUPLICATION_SETTINGS, threshold: 0.5 },
    }).carried(storedBoth(), document());

    expect(carried.findings.map((one) => one.id)).toEqual([
      "complexity:a.py::f",
    ]);
    expect(new MeasuredMetrics(carried).complexityUnmeasured(SETTINGS)).toBe(
      false,
    );
    expect(carried.settings.duplication).toBeUndefined();
  });

  it("carries duplication while complexity is not carried", () => {
    const carried = new FindingsCarry(SETTINGS).carried(
      storedBoth(15),
      document(),
    );

    expect(carried.settings.duplication).toBeDefined();
    expect(new MeasuredMetrics(carried).complexityUnmeasured(SETTINGS)).toBe(
      true,
    );
  });

  it("reports nothing unmeasured while complexity is switched off", () => {
    const off = {
      ...SETTINGS,
      warnings: { ...SETTINGS.warnings, complexity: false },
    };

    expect(new MeasuredMetrics(document()).complexityUnmeasured(off)).toBe(
      false,
    );
    expect(
      new FindingsCarry(off)
        .carried(storedBoth(), document())
        .findings.map((one) => one.id),
    ).toEqual(["duplication:a"]);
  });
});

describe("FindingsCarry across sensor versions", () => {
  it("does not carry across sensor versions", () => {
    const fresh = document({ sensor: { name: "structure", version: "19" } });
    const carried = new FindingsCarry(SETTINGS).carried(stored(), fresh);

    expect(carried).toBe(fresh);
    expect(carried.findings).toEqual([]);
    expect(carried.settings.duplication).toBeUndefined();
  });

  it("still carries when the versions are equal", () => {
    const carried = new FindingsCarry(SETTINGS).carried(stored(), document());

    expect(carried.findings.length).toBe(2);
  });
});
