import type { SensorFindings } from "@recognizer/core";
import { describe, expect, it } from "vitest";
import { StoredStructure } from "../../src/domain/measurement/structure/stored-structure.value-object.js";
import {
  DEFAULT_STRUCTURE_SETTINGS,
  STRUCTURE_SENSOR_VERSION,
  type StructureSettings,
} from "../../src/domain/measurement/structure/structure-settings.value-object.js";

const SETTINGS: StructureSettings = DEFAULT_STRUCTURE_SETTINGS;

function documentFor(
  settings: StructureSettings,
  overrides: Partial<SensorFindings> = {},
): SensorFindings {
  return {
    sensor: { name: "structure", version: STRUCTURE_SENSOR_VERSION },
    commit: "abc",
    modified: false,
    settings: { ...settings },
    findings: [],
    ...overrides,
  } as SensorFindings;
}

function context(settings: StructureSettings = SETTINGS) {
  return { commit: "abc", settings, unknownFiles: null };
}

describe("storedStructureReusable", () => {
  it("is reusable when every condition holds", () => {
    expect(
      new StoredStructure(documentFor(SETTINGS)).reusableFor(context()),
    ).toBe(true);
  });

  it("is not reusable when the commit differs", () => {
    expect(
      new StoredStructure(documentFor(SETTINGS)).reusableFor(context()),
    ).toBe(true);
    expect(
      new StoredStructure(
        documentFor(SETTINGS, { commit: "other" }),
      ).reusableFor(context()),
    ).toBe(false);
  });

  it("is not reusable when the document was written from a modified tree", () => {
    expect(
      new StoredStructure(documentFor(SETTINGS)).reusableFor(context()),
    ).toBe(true);
    expect(
      new StoredStructure(
        documentFor(SETTINGS, { modified: true }),
      ).reusableFor(context()),
    ).toBe(false);
  });

  it("is not reusable when the unknown files differ", () => {
    expect(
      new StoredStructure(documentFor(SETTINGS)).reusableFor(context()),
    ).toBe(true);
    expect(
      new StoredStructure(documentFor(SETTINGS)).reusableFor({
        ...context(),
        unknownFiles: { total: 1, byExtension: { ".x": 1 } } as never,
      }),
    ).toBe(false);
  });

  it("is not reusable when the sensor version differs", () => {
    expect(
      new StoredStructure(documentFor(SETTINGS)).reusableFor(context()),
    ).toBe(true);
    expect(
      new StoredStructure(
        documentFor(SETTINGS, {
          sensor: { name: "structure", version: "0" },
        }),
      ).reusableFor(context()),
    ).toBe(false);
  });

  it("is not reusable when the recorded duplication settings differ", () => {
    expect(
      new StoredStructure(documentFor(SETTINGS)).reusableFor(context()),
    ).toBe(true);
    expect(
      new StoredStructure(
        documentFor(SETTINGS, {
          settings: { ...SETTINGS, duplication: { other: 1 } },
        }),
      ).reusableFor(context()),
    ).toBe(false);
  });

  it("is not reusable when the recorded complexity limit differs", () => {
    expect(
      new StoredStructure(documentFor(SETTINGS)).reusableFor(context()),
    ).toBe(true);
    expect(
      new StoredStructure(
        documentFor(SETTINGS, {
          settings: {
            ...SETTINGS,
            complexity_limit: SETTINGS.complexity_limit + 1,
          },
        }),
      ).reusableFor(context()),
    ).toBe(false);
  });

  it("is not reusable when another setting differs", () => {
    expect(
      new StoredStructure(documentFor(SETTINGS)).reusableFor(context()),
    ).toBe(true);
    expect(
      new StoredStructure(
        documentFor(SETTINGS, {
          settings: { ...SETTINGS, entry_points: ["x"] },
        }),
      ).reusableFor(context()),
    ).toBe(false);
  });

  it("treats a recorded complexity limit as a mismatch when complexity warnings are off", () => {
    const off: StructureSettings = {
      ...SETTINGS,
      warnings: { ...SETTINGS.warnings, complexity: false },
    };
    const { complexity_limit: _limit, ...without } = { ...off };

    expect(
      new StoredStructure(documentFor(off, { settings: without })).reusableFor(
        context(off),
      ),
    ).toBe(true);
    expect(
      new StoredStructure(documentFor(off)).reusableFor(context(off)),
    ).toBe(false);
  });

  it("accepts a missing recorded complexity limit when complexity warnings are on", () => {
    const { complexity_limit: _limit, ...without } = { ...SETTINGS };

    expect(
      new StoredStructure(
        documentFor(SETTINGS, { settings: without }),
      ).reusableFor(context()),
    ).toBe(true);
  });
});
