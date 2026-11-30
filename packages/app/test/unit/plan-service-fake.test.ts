import { createPlanner } from "@recognizer/core";
import { describe, expect, it } from "vitest";
import type { PlanRequest } from "../../src/scan-freshness";
import type { PanelInput } from "../../src/scan-panel-model";
import { configOf, descriptionsOf, plainSensor } from "../fixtures";
import {
  type LoadedPlanData,
  planFactsOf,
  planFromFacts,
  planReads,
} from "../plan-service-fake";
import { type DocScan, repositoryFrom } from "./repository-from";

const FILES = { "a.py": "ha", "b.py": "hb", "c.py": "hc" };

const SCAN = repositoryFrom([
  {
    modules: Object.keys(FILES).map((id) => ({
      id,
      members: [{ kind: "function" }],
    })),
    edges: [],
    files: Object.entries(FILES).map(([path, hash]) => ({ path, hash })),
  } as unknown as DocScan,
]);

const DATA: LoadedPlanData = {
  scans: SCAN,
  measured: {
    crap: { inputs: FILES, tests: "t1" },
    mutation: { inputs: { ...FILES, "b.py": "x" }, tests: "t1" },
  },
  tests: "t1",
  describerRegistered: true,
  lineKinds: (id) => (id === "a.py" ? "out-of-date" : "current"),
  sensors: [
    {
      name: "crap",
      display: "C.R.A.P.",
      runsTests: false,
      scoped: false,
      registered: true,
    },
    {
      name: "mutation",
      display: "Mutation",
      runsTests: true,
      scoped: true,
      registered: true,
    },
  ],
  documents: {},
  structure: null,
};

const REQUEST: PlanRequest = {
  repository: "/repo",
  mode: "bring",
  ticks: {
    describe: true,
    analysis: true,
    ticked: ["crap"],
    armed: ["mutation"],
    onlyView: false,
    suites: {},
    folds: [],
  },
  scope: null,
  changed: ["a.py", "b.py"],
  added: [],
};

describe("plan service fake", () => {
  it("the_reads_hold_what_the_window_loaded", async () => {
    const view = await createPlanner(planReads(DATA))(REQUEST);

    expect(view.intent).toEqual({
      describe: true,
      describeAll: false,
      analysis: true,
      sense: ["crap", "mutation"],
      modules: ["a.py", "b.py"],
    });
    expect(view.gaps).toEqual({
      crap: ["a.py", "b.py"],
      mutation: ["a.py", "b.py"],
      describe: ["a.py"],
    });
    expect(view.never).toEqual([]);
    expect(view.work).toEqual({ describe: 1, crap: 3, mutation: 2 });
    expect(view.modules).toBe(2);
  });

  it("an off row reads as never measured", async () => {
    const input = (status: "off" | "not run") =>
      ({
        scans: SCAN,
        sensors: [{ name: "crap", status }],
        tests: "t1",
        describerRegistered: true,
        lines: { modules: [] },
        descriptions: descriptionsOf([], () => "current"),
        config: configOf("sensors:\n  crap: {}\n"),
        installed: { status: "ok", sensors: [plainSensor("crap")] },
        registeredSensors: ["crap"],
      }) as unknown as PanelInput;
    const off = await planFromFacts(REQUEST, planFactsOf(input("off")));
    const none = await planFromFacts(REQUEST, planFactsOf(input("not run")));

    expect(planFactsOf(input("off")).measured).toEqual({ crap: null });
    expect(off).toEqual(none);
  });
});
