import { describe, expect, it } from "vitest";
import { PluginName, type ScanTicks, TickSelection } from "../../src/index.js";

function ticks(over: Partial<ScanTicks> = {}): ScanTicks {
  return {
    describe: true,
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

    const result = TickSelection.of(copy).afterChange({
      kind: "suite",
      sensor: "crap",
      suite: "unit",
      ticked: true,
      suites: ["unit", "web"],
    }).ticks;

    expect(result).toEqual(
      TickSelection.of(original).afterChange({
        kind: "suite",
        sensor: "crap",
        suite: "unit",
        ticked: true,
        suites: ["unit", "web"],
      }).ticks,
    );
    expect(
      TickSelection.of(result).tickState(PluginName.of("crap"), [
        "unit",
        "web",
      ]),
    ).toBe("some");
  });

  it("same_reference_results_are_kept", () => {
    const open = ticks({ folds: [] });
    const folded = ticks({ folds: ["crap"] });

    expect(TickSelection.of(open).afterChange({ kind: "open" }).ticks).toBe(
      open,
    );
    expect(
      TickSelection.of(folded).afterChange({ kind: "open" }).ticks,
    ).not.toBe(folded);
    expect(
      TickSelection.of(folded).afterChange({ kind: "open" }).ticks.folds,
    ).toEqual([]);
  });

  it("empty_suites_is_the_old_constant", () => {
    expect(TickSelection.EMPTY_SUITES).toEqual({ suites: {}, folds: [] });
  });
});
