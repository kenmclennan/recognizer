import { describe, expect, it } from "vitest";
import {
  type PlanRequest,
  type PlanRow,
  ScanIntent,
  ScanPlans,
  type ScanTicks,
} from "../../src/index.js";

const ticks: ScanTicks = {
  describe: false,
  ticked: ["crap"],
  armed: [],
  onlyView: false,
  suites: {},
  folds: [],
};

const rows: PlanRow[] = [{ name: "crap", runsTests: false, suites: [] }];

function facts() {
  return {
    gaps: new Map([["crap", ["a.py"]]]),
    never: new Set<string>(),
  };
}

describe("plan types as plain data", () => {
  it("planFor_works_on_a_request_that_went_through_json", () => {
    const request: Parameters<ScanPlans["planFor"]>[0] = {
      mode: "bring",
      ticks,
      scope: null,
      changed: [],
      added: [],
    };
    const copy: typeof request = JSON.parse(JSON.stringify(request));

    const original = ScanPlans.of(rows, facts(), ["a.py"]).planFor(request);
    const copied = ScanPlans.of(rows, facts(), ["a.py"]).planFor(copy);

    expect(copied).toEqual(original);
    expect(original.intent.sense).toEqual(["crap"]);
    expect(original.work).toEqual({ crap: 1 });
  });

  it("members_are_callable_unbound", () => {
    const { tickedPhases } = ScanIntent;

    const phases = tickedPhases({ ...ticks, ticked: ["crap", "ghost"] }, rows);

    expect(phases.sense).toEqual(["crap"]);
    expect(phases.dropped).toEqual(["ghost"]);
  });

  it("suitesForSense_keeps_only_sensed_suites", () => {
    expect(
      ScanIntent.suitesForSense(["crap"], {
        crap: ["unit"],
        mutation: ["web"],
      }),
    ).toEqual({ crap: ["unit"] });
  });

  it("plannedWorkOf_is_reachable_on_the_view", () => {
    expect(
      ScanPlans.of(rows, facts(), ["a.py", "b.py", "c.py"]).plannedWork(
        2,
        ["crap"],
        null,
      ),
    ).toEqual({
      describe: 2,
      crap: 3,
    });
  });
});
