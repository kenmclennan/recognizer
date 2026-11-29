import { describe, expect, it } from "vitest";
import {
  analysisDescriptorOf,
  DEFAULT_STRUCTURE_SETTINGS,
  type SensorFindingsHeader,
} from "../../src/index.js";

const document = (
  over: Partial<SensorFindingsHeader> = {},
): SensorFindingsHeader => ({
  sensor: { name: "structure", version: "1" },
  commit: "c0ffee",
  modified: false,
  settings: {},
  ...over,
});

describe("the published structure status", () => {
  it("is off when the structure sensor is off", () => {
    expect(analysisDescriptorOf("off", document()).status).toEqual({
      status: "off",
    });
  });

  it("is not run without a stored document", () => {
    expect(
      analysisDescriptorOf(DEFAULT_STRUCTURE_SETTINGS, null).status,
    ).toEqual({ status: "not run" });
    expect(analysisDescriptorOf(DEFAULT_STRUCTURE_SETTINGS).status).toEqual({
      status: "not run",
    });
  });

  it("is ran with the commit and no unknownFiles key when the document has none", () => {
    expect(
      analysisDescriptorOf(DEFAULT_STRUCTURE_SETTINGS, document()).status,
    ).toEqual({ status: "ran", commit: "c0ffee", modified: false });
  });

  it("carries a modified document", () => {
    expect(
      analysisDescriptorOf(
        DEFAULT_STRUCTURE_SETTINGS,
        document({ modified: true }),
      ).status,
    ).toEqual({ status: "ran", commit: "c0ffee", modified: true });
  });

  it("carries the unknown files the document names", () => {
    const unknownFiles = { languages: ["xyz"], files: ["a.xyz"] };
    const status = analysisDescriptorOf(
      DEFAULT_STRUCTURE_SETTINGS,
      document({ unknownFiles }),
    ).status;

    expect(status).toEqual({
      status: "ran",
      commit: "c0ffee",
      modified: false,
      unknownFiles,
    });
  });
});
