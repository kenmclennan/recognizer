import { describe, expect, it } from "vitest";
import { PluginName, type ScanTicks, TickSelection } from "../../src/index.js";

const ALL = ["unit", "integration", "web"];

function ticks(over: Partial<ScanTicks> = {}): ScanTicks {
  return {
    describe: false,
    ticked: [],
    armed: [],
    onlyView: false,
    suites: {},
    folds: [],
    ...over,
  };
}

const entry = (ticked: string[], known: string[] = ALL) => ({ ticked, known });

describe("suite ticks", () => {
  it("reads a suite as ticked when it is in ticked or new to the config, and none when the sensor has no entry", () => {
    const suites = { crap: entry(["unit"], ["unit", "web"]) };

    const selection = TickSelection.of(ticks({ suites }));

    expect(
      selection.tickedSuites(PluginName.of("crap"), ["unit", "web", "e2e"]),
    ).toEqual(["unit", "e2e"]);
    expect(selection.tickedSuites(PluginName.of("mutation"), ["unit"])).toEqual(
      [],
    );
    expect(
      TickSelection.of(ticks()).tickedSuites(PluginName.of("crap"), ALL),
    ).toEqual([]);
  });

  it("reads the sensor tick as on, some or off from armed and the suite ticks", () => {
    const armed = ["crap"];

    expect(
      TickSelection.of(
        ticks({ armed, suites: { crap: entry(ALL) } }),
      ).tickState(PluginName.of("crap"), ALL),
    ).toBe("on");
    expect(
      TickSelection.of(
        ticks({ armed, suites: { crap: entry(["unit"]) } }),
      ).tickState(PluginName.of("crap"), ALL),
    ).toBe("some");
    expect(
      TickSelection.of(ticks({ armed, suites: { crap: entry([]) } })).tickState(
        PluginName.of("crap"),
        ALL,
      ),
    ).toBe("off");
  });

  it("reads the sensor tick off when it is not in armed even with every suite ticked", () => {
    expect(
      TickSelection.of(
        ticks({ armed: [], suites: { crap: entry(ALL) } }),
      ).tickState(PluginName.of("crap"), ALL),
    ).toBe("off");
  });

  it("arms a sensor by ticking every suite, whatever selection was remembered", () => {
    const none = TickSelection.of(ticks()).afterChange({
      kind: "sensor",
      sensor: "crap",
      ticked: true,
      suites: ALL,
    }).ticks;

    expect(none.armed).toEqual(["crap"]);
    expect(none.suites.crap).toEqual(entry(ALL));

    const some = TickSelection.of(
      ticks({ suites: { crap: entry(["unit"]) } }),
    ).afterChange({
      kind: "sensor",
      sensor: "crap",
      ticked: true,
      suites: ALL,
    }).ticks;

    expect(some.armed).toEqual(["crap"]);
    expect(some.suites.crap?.ticked).toEqual(ALL);
  });

  it("disarms an on or some sensor and unticks every one of its suites", () => {
    const armed = ticks({
      armed: ["crap", "mutation"],
      suites: { crap: entry(["unit", "web"]), mutation: entry(ALL) },
    });
    const next = TickSelection.of(armed).afterChange({
      kind: "sensor",
      sensor: "crap",
      ticked: true,
      suites: ALL,
    }).ticks;

    expect(next.armed).toEqual(["mutation"]);
    expect(next.suites.crap?.ticked).toEqual([]);
    expect(next.suites.mutation).toEqual(entry(ALL));
    expect(TickSelection.of(next).tickState(PluginName.of("crap"), ALL)).toBe(
      "off",
    );
  });

  it("ticks every suite when the sensor is ticked, whatever was remembered", () => {
    const next = TickSelection.of(
      ticks({ suites: { crap: entry(["unit"]) } }),
    ).afterChange({
      kind: "sensor",
      sensor: "crap",
      ticked: true,
      suites: ALL,
    }).ticks;

    expect(next.armed).toEqual(["crap"]);
    expect(next.suites.crap?.ticked).toEqual(ALL);
    expect(TickSelection.of(next).tickState(PluginName.of("crap"), ALL)).toBe(
      "on",
    );
  });

  it("arms an unticked sensor with only the suite ticked, ignoring stale suite ticks", () => {
    const next = TickSelection.of(
      ticks({ suites: { crap: entry(ALL) } }),
    ).afterChange({
      kind: "suite",
      sensor: "crap",
      suite: "web",
      ticked: true,
      suites: ALL,
    }).ticks;

    expect(next.armed).toEqual(["crap"]);
    expect(next.suites.crap?.ticked).toEqual(["web"]);
    expect(TickSelection.of(next).tickState(PluginName.of("crap"), ALL)).toBe(
      "some",
    );
  });

  it("disarms the sensor when the last ticked suite is unticked", () => {
    const armed = ticks({
      armed: ["crap", "mutation"],
      suites: { crap: entry(["web"]) },
    });
    const next = TickSelection.of(armed).afterChange({
      kind: "suite",
      sensor: "crap",
      suite: "web",
      ticked: false,
      suites: ALL,
    }).ticks;

    expect(next.armed).toEqual(["mutation"]);
    expect(TickSelection.of(next).tickState(PluginName.of("crap"), ALL)).toBe(
      "off",
    );
  });

  it("opens the panel with every fold closed", () => {
    const open = ticks({ folds: ["crap", "mutation"] });

    expect(
      TickSelection.of(open).afterChange({ kind: "open" }).ticks.folds,
    ).toEqual([]);
    expect(
      TickSelection.of(ticks()).afterChange({ kind: "open" }).ticks,
    ).toEqual(ticks());
  });

  it("toggles a suite, stores every configured suite as known and arms its sensor on ticking", () => {
    const next = TickSelection.of(ticks()).afterChange({
      kind: "suite",
      sensor: "crap",
      suite: "web",
      ticked: true,
      suites: ALL,
    }).ticks;

    expect(next.suites.crap).toEqual({ ticked: ["web"], known: ALL });
    expect(next.armed).toEqual(["crap"]);

    const off = TickSelection.of(next).afterChange({
      kind: "suite",
      sensor: "crap",
      suite: "web",
      ticked: false,
      suites: ALL,
    }).ticks;

    expect(off.suites.crap?.ticked).toEqual([]);
    expect(off.armed).toEqual([]);
    expect(TickSelection.of(off).tickState(PluginName.of("crap"), ALL)).toBe(
      "off",
    );
  });

  it("keeps each sensor's suite ticks independent", () => {
    const next = TickSelection.of(
      ticks({ suites: { mutation: entry(["web"]) } }),
    ).afterChange({
      kind: "suite",
      sensor: "crap",
      suite: "unit",
      ticked: true,
      suites: ALL,
    }).ticks;

    expect(next.suites.crap?.ticked).toEqual(["unit"]);
    expect(next.suites.mutation).toEqual(entry(["web"]));
  });

  it("keeps folds closed by default and remembers the ones toggled open", () => {
    expect(ticks().folds).toEqual([]);

    const open = TickSelection.of(ticks()).afterChange({
      kind: "fold",
      sensor: "mutation",
    }).ticks;

    expect(open.folds).toEqual(["mutation"]);
    expect(
      TickSelection.of(open).afterChange({ kind: "fold", sensor: "mutation" })
        .ticks.folds,
    ).toEqual([]);
    expect(
      TickSelection.of(open).afterChange({
        kind: "sensor",
        sensor: "crap",
        ticked: true,
        suites: ALL,
      }).ticks.folds,
    ).toEqual(["mutation"]);
  });
});

describe("phasesFor with suites", () => {
  const suites = ALL.map((name) => ({
    name,
    language: name === "web" ? "typescript" : "python",
  }));
  const rows = [
    {
      name: "crap",
      display: "C.R.A.P.",
      runsTests: true,
      scoped: false,
      registered: true,
      suites,
    },
    {
      name: "duplication",
      display: "Duplication",
      runsTests: false,
      scoped: false,
      registered: false,
    },
    {
      name: "mutation",
      display: "Mutation",
      runsTests: true,
      scoped: false,
      registered: true,
      suites,
    },
  ];

  it("leaves a sensor out of sense when it is not in armed however its suites are ticked", () => {
    const plan = TickSelection.of(
      ticks({ suites: { crap: entry(ALL) } }),
    ).phases(rows);

    expect(plan.sense).toEqual([]);
    expect(plan.suites).toEqual({});
  });

  it("leaves a sensor out of sense when it is in armed with no suite ticked", () => {
    const plan = TickSelection.of(
      ticks({ armed: ["crap"], suites: { crap: entry([]) } }),
    ).phases(rows);

    expect(plan.sense).toEqual([]);
  });

  it("returns the ticked suites in config order for each armed sensor", () => {
    const plan = TickSelection.of(
      ticks({
        armed: ["crap", "mutation"],
        suites: {
          crap: entry(["web", "unit"]),
          mutation: entry(["integration"]),
        },
      }),
    ).phases(rows);

    expect(plan.sense).toEqual(["crap", "mutation"]);
    expect(plan.suites).toEqual({
      crap: ["unit", "web"],
      mutation: ["integration"],
    });
  });
});

describe("onlyArmed", () => {
  const plan = {
    describe: false,
    describeAll: false,
    sense: ["mutation", "crap", "alpha"],
    modules: null,
    suites: { mutation: ["unit"], crap: ["unit"] },
  };
  const testing = ["crap", "mutation"];

  it("drops an unarmed test-running sensor and its suites and keeps the armed one", () => {
    expect(plan.sense[0]).toBe("mutation");
    expect(plan.suites.mutation).toEqual(["unit"]);

    const result = TickSelection.of(ticks({ armed: ["crap"] })).onlyArmed(
      plan,
      testing,
    );

    expect(result.sense).toEqual(["crap", "alpha"]);
    expect(result.suites).toEqual({ crap: ["unit"] });
  });

  it("returns the plan unchanged when every test-running sensor is armed", () => {
    expect(
      TickSelection.of(ticks({ armed: ["crap", "mutation"] })).onlyArmed(
        plan,
        testing,
      ),
    ).toEqual(plan);
  });

  it("keeps only plain sensors when none is armed", () => {
    const result = TickSelection.of(ticks({ armed: [] })).onlyArmed(
      plan,
      testing,
    );

    expect(result.sense).toEqual(["alpha"]);
    expect(result.suites).toEqual({});
  });

  it("keeps a plain sensor that is not armed", () => {
    expect(
      TickSelection.of(ticks({ armed: [] })).onlyArmed(
        { ...plan, sense: ["alpha"] },
        testing,
      ).sense,
    ).toEqual(["alpha"]);
  });
});

describe("an armed sensor with no suites entry", () => {
  it("reads every suite as ticked and the sensor as on", () => {
    const armed = ticks({ armed: ["crap"] });

    expect(ALL.length).toBeGreaterThan(0);
    expect(
      TickSelection.of(armed).tickedSuites(PluginName.of("crap"), ALL),
    ).toEqual(ALL);
    expect(TickSelection.of(armed).tickState(PluginName.of("crap"), ALL)).toBe(
      "on",
    );
  });

  it("keeps the answer from an entry when the sensor has one", () => {
    const armed = ticks({
      armed: ["crap"],
      suites: { crap: entry(["unit"], ["unit", "integration"]) },
    });

    expect(
      TickSelection.of(armed).tickedSuites(PluginName.of("crap"), ALL),
    ).toEqual(["unit", "web"]);
    expect(TickSelection.of(armed).tickState(PluginName.of("crap"), ALL)).toBe(
      "some",
    );
  });

  it("reads no suite as ticked and the sensor as off when it is not armed", () => {
    expect(
      TickSelection.of(ticks()).tickedSuites(PluginName.of("crap"), ALL),
    ).toEqual([]);
    expect(
      TickSelection.of(ticks()).tickState(PluginName.of("crap"), ALL),
    ).toBe("off");
  });

  it("keeps the other suites ticked when one is unticked", () => {
    const next = TickSelection.of(ticks({ armed: ["crap"] })).afterChange({
      kind: "suite",
      sensor: "crap",
      suite: "unit",
      ticked: false,
      suites: ALL,
    }).ticks;

    expect(next.suites.crap?.ticked).toEqual(["integration", "web"]);
    expect(TickSelection.of(next).tickState(PluginName.of("crap"), ALL)).toBe(
      "some",
    );
  });

  it("reads each sensor on its own entry in one ticks value (non-gating)", () => {
    const both = ticks({
      armed: ["crap", "mutation"],
      suites: { mutation: entry(["unit"]) },
    });

    expect(TickSelection.of(both).tickState(PluginName.of("crap"), ALL)).toBe(
      "on",
    );
    expect(
      TickSelection.of(both).tickState(PluginName.of("mutation"), ALL),
    ).toBe("some");
  });
});
