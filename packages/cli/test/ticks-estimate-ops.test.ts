import { describe, expect, it } from "vitest";
import { estimateRequestOf } from "../src/serve/estimate-ops.js";

const estimate = (intent: Record<string, unknown>) => ({
  intent: { describe: false, sense: [], ...intent },
  planWork: {},
  parts: [],
  work: {},
});

describe("estimateRequestOf", () => {
  it("accepts an intent with no analysis and carries none", () => {
    const request = estimateRequestOf(estimate({}));

    expect(Object.hasOwn(request.intent, "analysis")).toBe(false);
  });

  it("plans exactly the named sense list", () => {
    expect(
      estimateRequestOf(estimate({ sense: ["mutation"] })).intent.sense,
    ).toEqual(["mutation"]);
  });
});
