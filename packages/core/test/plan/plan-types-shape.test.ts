import { describe, expect, it } from "vitest";
import {
  PlanRequest,
  type PlanRow,
  ScanIntent,
  ScanPlanView,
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
    const request: Parameters<typeof PlanRequest.planFor>[0] = {
      mode: "bring",
      ticks,
      scope: null,
      changed: [],
      added: [],
    };
    const copy: typeof request = JSON.parse(JSON.stringify(request));

    const original = PlanRequest.planFor(request, rows, facts(), ["a.py"]);
    const copied = PlanRequest.planFor(copy, rows, facts(), ["a.py"]);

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
    expect(ScanPlanView.plannedWorkOf(2, ["crap"], null, 3, new Set())).toEqual(
      { describe: 2, crap: 3 },
    );
  });
});
