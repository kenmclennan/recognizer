import { describe, expect, it } from "vitest";
import { PublishedLimitRules, type PublishedLimits } from "../../src/index.js";
import { STRUCTURE_SENSOR } from "../configuration/structure-manifest.js";

const limitsOf = (values: Record<string, unknown> = {}) =>
  PublishedLimitRules.of([
    { settings: STRUCTURE_SENSOR.settings, values },
  ]).limits();

const complexity = (limits: PublishedLimits) =>
  limits.cells.find((cell) => cell.metric === "complexity");

describe("the published analysis limits", () => {
  it("is 20 for a long function and 10 for complexity under the structure sensor's defaults", () => {
    const limits = limitsOf();

    expect(limits.longFunction).toBe(20);
    expect(complexity(limits)).toEqual({
      metric: "complexity",
      direction: "above",
      value: 10,
      tone: "amber",
    });
    expect(limits.cells.map((cell) => cell.metric)).toEqual([
      "function_length",
      "complexity",
    ]);
  });

  it("carries a configured complexity limit of 15", () => {
    expect(
      complexity(limitsOf({ warnings: { complexity: { limit: 15 } } }))?.value,
    ).toBe(15);
  });

  it("carries a configured long-function limit of 30", () => {
    expect(
      limitsOf({ warnings: { long_function: { limit: 30 } } }).longFunction,
    ).toBe(30);
  });

  it("has no complexity limit when the complexity warning is off", () => {
    const limits = limitsOf({ warnings: { complexity: false } });

    expect(complexity(limits)?.value).toBeNull();
    expect(limits.longFunction).toBe(20);
  });

  it("states 20 for a long function when its warning is off", () => {
    const limits = limitsOf({ warnings: { long_function: false } });

    expect(limits.longFunction).toBe(20);
    expect(complexity(limits)?.value).toBe(10);
  });

  it("states 20 and no complexity limit when no installed sensor publishes a limit", () => {
    const limits = PublishedLimitRules.of([]).limits();

    expect(limits.longFunction).toBe(20);
    expect(complexity(limits)).toBeUndefined();
  });

  it("tones a limit red when its severity setting says violation", () => {
    const limits = PublishedLimitRules.of([
      {
        settings: [
          {
            key: "coverage.below",
            limit: {
              metric: "coverage",
              direction: "below",
              severity: "coverage.severity",
            },
            default: 0.5,
          },
          { key: "coverage.severity", default: "warning" },
        ],
        values: { coverage: { severity: "violation" } },
      },
    ]).limits();

    expect(limits.cells).toEqual([
      { metric: "coverage", direction: "below", value: 0.5, tone: "red" },
    ]);
  });
});
