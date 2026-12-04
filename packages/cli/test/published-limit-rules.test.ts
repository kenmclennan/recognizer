import {
  DEFAULT_STRUCTURE_SETTINGS,
  type PublishedLimits,
  type StructureSettings,
} from "@recognizer/core";
import { describe, expect, it } from "vitest";
import { PublishedLimitRules } from "../src/published-limit-rules.js";

const settings = (
  over: Partial<Omit<StructureSettings, "warnings">> & {
    warnings?: Partial<StructureSettings["warnings"]>;
  } = {},
): StructureSettings => ({
  ...DEFAULT_STRUCTURE_SETTINGS,
  ...over,
  warnings: { ...DEFAULT_STRUCTURE_SETTINGS.warnings, ...over.warnings },
});

const complexity = (limits: PublishedLimits) =>
  limits.cells.find((cell) => cell.metric === "complexity");

describe("the published analysis limits", () => {
  it("is 20 for a long function and 10 for complexity under the structure sensor's defaults", () => {
    const limits = PublishedLimitRules.of(settings()).limits();

    expect(limits.longFunction).toBe(20);
    expect(complexity(limits)).toEqual({
      metric: "complexity",
      direction: "above",
      value: 10,
      tone: "amber",
    });
    expect(limits.cells).toHaveLength(1);
  });

  it("carries a configured complexity limit of 15", () => {
    expect(
      complexity(
        PublishedLimitRules.of(settings({ complexity_limit: 15 })).limits(),
      )?.value,
    ).toBe(15);
  });

  it("carries a configured long-function limit of 30", () => {
    expect(
      PublishedLimitRules.of(settings({ long_function_limit: 30 })).limits()
        .longFunction,
    ).toBe(30);
  });

  it("has no complexity limit when the complexity warning is off", () => {
    const limits = PublishedLimitRules.of(
      settings({ warnings: { complexity: false }, complexity_limit: 15 }),
    ).limits();

    expect(complexity(limits)?.value).toBeNull();
    expect(limits.longFunction).toBe(20);
  });

  it("states 20 for a long function when its warning is off", () => {
    const limits = PublishedLimitRules.of(
      settings({ warnings: { long_function: false }, long_function_limit: 30 }),
    ).limits();

    expect(limits.longFunction).toBe(20);
    expect(complexity(limits)?.value).toBe(10);
  });

  it("states 20 and no complexity limit when the structure sensor is off", () => {
    const limits = PublishedLimitRules.of("off").limits();

    expect(limits.longFunction).toBe(20);
    expect(complexity(limits)?.value).toBeNull();
  });
});
