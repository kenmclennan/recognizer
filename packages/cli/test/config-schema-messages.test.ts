import { describe, expect, it } from "vitest";
import { schemaMessages } from "../src/config-parse.js";

describe("config schema messages", () => {
  it("collapses nested choices to the duplication value's own error", () => {
    expect(
      schemaMessages({
        sensors: { structure: { duplication: { threshold: 1.5 } } },
      }),
    ).toEqual(["config/sensors/structure/duplication/threshold must be <= 1"]);
  });

  it("keeps every error of the intended branch, in order", () => {
    expect(
      schemaMessages({
        sensors: {
          structure: { duplication: { threshold: 0, min_lines: 0 } },
        },
      }),
    ).toEqual([
      "config/sensors/structure/duplication/threshold must be > 0",
      "config/sensors/structure/duplication/min_lines must be >= 1",
    ]);
  });

  it("collapses a choice that failed on a required property", () => {
    expect(
      schemaMessages({
        sensors: { structure: { warnings: { long_function: {} } } },
      }),
    ).toEqual([
      "config/sensors/structure/warnings/long_function must have required property 'limit'",
    ]);
  });

  it("keeps every branch when the value fits none of them", () => {
    expect(schemaMessages({ sensors: { structure: "on" } })).toEqual([
      "config/sensors/structure must be object",
      "config/sensors/structure must be equal to constant",
      "config/sensors/structure must match exactly one schema in oneOf",
    ]);
  });

  it("collapses the outer choice and keeps an inner choice the value fits no branch of", () => {
    expect(
      schemaMessages({ sensors: { structure: { duplication: true } } }),
    ).toEqual([
      "config/sensors/structure/duplication must be equal to constant",
      "config/sensors/structure/duplication must be object",
      "config/sensors/structure/duplication must match exactly one schema in oneOf",
    ]);
  });

  it("keeps every branch when more than one could be intended", () => {
    expect(schemaMessages({ sensors: { crap: { threshold: 0 } } })).toEqual([
      "config/sensors/crap must have required property 'command'",
      "config/sensors/crap must NOT have additional properties (threshold)",
      "config/sensors/crap/threshold must be > 0",
      "config/sensors/crap must match exactly one schema in oneOf",
    ]);
  });

  it("answers nothing for a valid document", () => {
    expect(schemaMessages({ sensors: { structure: "off" } })).toEqual([]);
  });
});
