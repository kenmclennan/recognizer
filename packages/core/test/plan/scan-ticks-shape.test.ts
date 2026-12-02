import { describe, expect, it } from "vitest";
import { ScanTicks } from "../../src/index.js";

function ticks(over: Partial<ScanTicks> = {}): ScanTicks {
  return {
    describe: true,
    analysis: true,
    ticked: null,
    armed: ["crap"],
    onlyView: false,
    suites: { crap: { ticked: ["unit"], known: ["unit", "web"] } },
    folds: [],
    ...over,
  };
}

describe("ScanTicks as plain data", () => {
  it("members_work_on_a_value_that_went_through_json", () => {
    const original = ticks();
    const copy: ScanTicks = JSON.parse(JSON.stringify(original));

    const result = ScanTicks.afterSuiteTick(copy, "crap", "unit", true, [
      "unit",
      "web",
    ]);

    expect(result).toEqual(
      ScanTicks.afterSuiteTick(original, "crap", "unit", true, ["unit", "web"]),
    );
    expect(ScanTicks.sensorTickState(result, "crap", ["unit", "web"])).toBe(
      "some",
    );
  });

  it("same_reference_results_are_kept", () => {
    const open = ticks({ folds: [] });
    const folded = ticks({ folds: ["crap"] });

    expect(ScanTicks.afterPanelOpen(open)).toBe(open);
    expect(ScanTicks.afterPanelOpen(folded)).not.toBe(folded);
    expect(ScanTicks.afterPanelOpen(folded).folds).toEqual([]);
  });

  it("afterTickChange_analysis_returns_input", () => {
    const start = ticks();

    expect(
      ScanTicks.afterTickChange(start, { kind: "analysis", ticked: false }),
    ).toBe(start);
  });

  it("emptySuites_is_the_old_constant", () => {
    expect(ScanTicks.emptySuites).toEqual({ suites: {}, folds: [] });
  });
});
