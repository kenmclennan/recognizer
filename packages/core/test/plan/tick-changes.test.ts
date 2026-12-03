import { describe, expect, it } from "vitest";
import { type ScanTicks, TickSelection } from "../../src/index.js";

const START: ScanTicks = {
  describe: false,
  ticked: null,
  armed: [],
  onlyView: false,
  suites: {},
  folds: [],
};

const SUITES = ["unit", "web"];

describe("tick changes", () => {
  it("applies each change to the result of the one before", () => {
    const once = TickSelection.of(START).afterChange({
      kind: "suite",
      sensor: "crap",
      suite: "unit",
      ticked: true,
      suites: SUITES,
    }).ticks;
    const twice = TickSelection.of(once).afterChange({
      kind: "suite",
      sensor: "crap",
      suite: "web",
      ticked: true,
      suites: SUITES,
    }).ticks;

    expect(
      TickSelection.of(START).afterChanges([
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
      ]).ticks,
    ).toEqual(twice);
    expect(twice.suites.crap?.ticked).toEqual(["unit", "web"]);
  });

  it("arms a sensor without suites and unarms it", () => {
    const on = TickSelection.of(START).afterChanges([
      { kind: "sensor", sensor: "crap", ticked: true, suites: [] },
    ]).ticks;

    expect(on.armed).toEqual(["crap"]);
    expect(
      TickSelection.of(on).afterChanges([
        { kind: "sensor", sensor: "crap", ticked: false, suites: [] },
      ]).ticks.armed,
    ).toEqual([]);
  });

  it("ticks a sensor with suites through the suite rule", () => {
    const on = TickSelection.of(START).afterChanges([
      { kind: "sensor", sensor: "crap", ticked: true, suites: SUITES },
    ]).ticks;

    expect(on.armed).toEqual(["crap"]);
    expect(on.suites.crap?.ticked).toEqual(SUITES);
  });

  it("ticks a plain sensor from the plain list when none is stored", () => {
    expect(
      TickSelection.of(START).afterChanges([
        { kind: "plain", sensor: "a", ticked: false, plain: ["a", "b"] },
      ]).ticks.ticked,
    ).toEqual(["b"]);
  });

  it("sets describe and only-view, toggles a fold and closes folds on open", () => {
    const set = TickSelection.of(START).afterChanges([
      { kind: "describe", ticked: true },
      { kind: "onlyView", on: true },
      { kind: "fold", sensor: "crap" },
    ]).ticks;

    expect(set).toMatchObject({
      describe: true,
      onlyView: true,
      folds: ["crap"],
    });
    expect(
      TickSelection.of(set).afterChanges([{ kind: "open" }]).ticks.folds,
    ).toEqual([]);
  });
});
