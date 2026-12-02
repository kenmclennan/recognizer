import { describe, expect, it } from "vitest";
import { estimateRequestOf } from "../src/serve/estimate-ops.js";
import { changeOf, ticksOf } from "../src/serve/ticks-ops.js";
import { ArgsError } from "../src/serve/wire.js";

const ticks = (over: Record<string, unknown> = {}) => ({
  describe: false,
  analysis: true,
  ticked: null,
  armed: [],
  onlyView: false,
  suites: {},
  folds: [],
  ...over,
});

const estimate = (intent: Record<string, unknown>) => ({
  intent: { describe: false, sense: [], ...intent },
  planWork: {},
  parts: [],
  work: {},
});

describe("ticksOf", () => {
  it("accepts input with no analysis, reading it as true", () => {
    const { analysis: _dropped, ...bare } = ticks();

    expect(ticksOf(bare).analysis).toBe(true);
  });

  it("accepts a boolean analysis", () => {
    expect(ticksOf(ticks({ analysis: false })).analysis).toBe(false);
  });

  it("faults on a non-boolean analysis", () => {
    expect(() => ticksOf(ticks({ analysis: "yes" }))).toThrow(ArgsError);
  });
});

describe("estimateRequestOf", () => {
  it("accepts an intent with no analysis and carries none", () => {
    const request = estimateRequestOf(estimate({}));

    expect(Object.hasOwn(request.intent, "analysis")).toBe(false);
  });

  it("accepts a boolean analysis and carries it", () => {
    expect(
      estimateRequestOf(estimate({ analysis: false })).intent.analysis,
    ).toBe(false);
  });

  it("adds the core-published sensors ahead of the named ones when analysis is true", () => {
    const request = estimateRequestOf(
      estimate({ analysis: true, sense: ["mutation"] }),
    );

    expect(request.intent.sense).toEqual(["structure", "mutation"]);
  });

  it("does not repeat a core-published sensor the request already names", () => {
    const request = estimateRequestOf(
      estimate({ analysis: true, sense: ["structure", "mutation"] }),
    );

    expect(request.intent.sense).toEqual(["structure", "mutation"]);
  });

  it("adds no sensor when analysis is false or absent", () => {
    expect(
      estimateRequestOf(estimate({ analysis: false, sense: ["mutation"] }))
        .intent.sense,
    ).toEqual(["mutation"]);
    expect(
      estimateRequestOf(estimate({ sense: ["mutation"] })).intent.sense,
    ).toEqual(["mutation"]);
  });

  it("faults on a non-boolean analysis", () => {
    expect(() => estimateRequestOf(estimate({ analysis: 1 }))).toThrow(
      ArgsError,
    );
  });
});

describe("changeOf", () => {
  it("still parses an analysis change", () => {
    expect(changeOf({ kind: "analysis", ticked: false })).toEqual({
      kind: "analysis",
      ticked: false,
    });
  });
});
