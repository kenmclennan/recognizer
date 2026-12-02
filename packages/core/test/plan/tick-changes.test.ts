import { describe, expect, it } from "vitest";
import { ScanTicks } from "../../src/index.js";

const START: ScanTicks = {
  describe: false,
  analysis: true,
  ticked: null,
  armed: [],
  onlyView: false,
  suites: {},
  folds: [],
};

const SUITES = ["unit", "web"];

describe("tick changes", () => {
  it("applies each change to the result of the one before", () => {
    const once = ScanTicks.afterSuiteTick(START, "crap", "unit", true, SUITES);
    const twice = ScanTicks.afterSuiteTick(once, "crap", "web", true, SUITES);

    expect(
      ScanTicks.afterTickChanges(START, [
        {
          kind: "suite",
          sensor: "crap",
          suite: "unit",
          ticked: true,
          suites: SUITES,
        },
        {
          kind: "suite",
          sensor: "crap",
          suite: "web",
          ticked: true,
          suites: SUITES,
        },
      ]),
    ).toEqual(twice);
    expect(twice.suites.crap?.ticked).toEqual(["unit", "web"]);
  });

  it("arms a sensor without suites and unarms it", () => {
    const on = ScanTicks.afterTickChanges(START, [
      { kind: "sensor", sensor: "crap", ticked: true, suites: [] },
    ]);

    expect(on.armed).toEqual(["crap"]);
    expect(
      ScanTicks.afterTickChanges(on, [
        { kind: "sensor", sensor: "crap", ticked: false, suites: [] },
      ]).armed,
    ).toEqual([]);
  });

  it("ticks a sensor with suites through the suite rule", () => {
    const on = ScanTicks.afterTickChanges(START, [
      { kind: "sensor", sensor: "crap", ticked: true, suites: SUITES },
    ]);

    expect(on.armed).toEqual(["crap"]);
    expect(on.suites.crap?.ticked).toEqual(SUITES);
  });

  it("ticks a plain sensor from the plain list when none is stored", () => {
    expect(
      ScanTicks.afterTickChanges(START, [
        { kind: "plain", sensor: "a", ticked: false, plain: ["a", "b"] },
      ]).ticked,
    ).toEqual(["b"]);
  });

  it("sets describe and only-view, ignores an analysis change, toggles a fold and closes folds on open", () => {
    const set = ScanTicks.afterTickChanges(START, [
      { kind: "describe", ticked: true },
      { kind: "analysis", ticked: false },
      { kind: "onlyView", on: true },
      { kind: "fold", sensor: "crap" },
    ]);

    expect(set).toMatchObject({
      describe: true,
      analysis: START.analysis,
      onlyView: true,
      folds: ["crap"],
    });
    expect(ScanTicks.afterTickChanges(set, [{ kind: "open" }]).folds).toEqual(
      [],
    );
  });
});
