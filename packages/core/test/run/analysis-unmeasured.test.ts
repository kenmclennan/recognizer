import { describe, expect, it } from "vitest";
import {
  analysisDescriptorOf,
  DEFAULT_STRUCTURE_SETTINGS,
  type SensorFindingsHeader,
  type StructureSettings,
} from "../../src/index.js";

const settings = (
  over: Partial<StructureSettings> & {
    warnings?: Partial<StructureSettings["warnings"]>;
  } = {},
): StructureSettings => ({
  ...DEFAULT_STRUCTURE_SETTINGS,
  ...over,
  warnings: { ...DEFAULT_STRUCTURE_SETTINGS.warnings, ...over.warnings },
});

const document = (
  stored: Record<string, unknown> = {},
): SensorFindingsHeader => ({
  sensor: { name: "structure", version: "1" },
  commit: "c0ffee",
  modified: false,
  settings: stored,
});

describe("the published unmeasured metrics", () => {
  it("names duplication when the stored document lacks its settings", () => {
    const stored = document({ complexity_limit: 10 });

    expect(analysisDescriptorOf(settings(), stored).unmeasured).toEqual([
      "duplication",
    ]);
  });

  it("names duplication then complexity when the document has neither", () => {
    expect(analysisDescriptorOf(settings(), document()).unmeasured).toEqual([
      "duplication",
      "complexity",
    ]);
  });

  it("is empty when the document carries both", () => {
    const stored = document({ duplication: {}, complexity_limit: 10 });

    expect(analysisDescriptorOf(settings(), stored).unmeasured).toEqual([]);
  });

  it("is empty when the structure sensor is off", () => {
    expect(analysisDescriptorOf("off", document()).unmeasured).toEqual([]);
  });

  it("is empty when there is no stored document", () => {
    expect(analysisDescriptorOf(settings(), null).unmeasured).toEqual([]);
    expect(analysisDescriptorOf(settings()).unmeasured).toEqual([]);
  });

  it("leaves duplication out when the settings turn it off", () => {
    const stored = document({ complexity_limit: 10 });

    expect(
      analysisDescriptorOf(settings({ duplication: false }), stored).unmeasured,
    ).toEqual([]);
    expect(
      analysisDescriptorOf(settings({ duplication: false }), document())
        .unmeasured,
    ).toEqual(["complexity"]);
  });
});
