import { describe, expect, it } from "vitest";
import {
  type LiveRowFacts,
  type MissedModules,
  type PlanPhases,
  planScan,
} from "../../src/index.js";

const MISSED: MissedModules[] = [
  { sensor: "mutation", reason: "excluded", modules: ["a.py"] },
  { sensor: "structure", reason: "unknown", modules: ["b.py"] },
];

function phasesOver(live?: LiveRowFacts): PlanPhases {
  return {
    readSensorRows: () => [],
    readModules: () => [],
    findSensorGaps: () => ({ gaps: {}, never: [] }),
    findDescribeGap: () => null,
    findMissedModules: () => MISSED,
    ...(live === undefined ? {} : { liveRowFacts: () => live }),
  };
}

const REQUEST = {
  repository: "/repo",
  mode: "update",
  ticks: { describe: false, ticked: [], analysis: false, armed: [] },
  scope: null,
  changed: [],
  added: [],
} as unknown as Parameters<typeof planScan>[1];

describe("the plan's missed modules", () => {
  it("lists every entry when no live row facts are held", () => {
    expect(planScan(phasesOver(), REQUEST).missed).toEqual(MISSED);
  });

  it("drops the entry of a row that failed", () => {
    const live: LiveRowFacts = {
      run: null,
      outcomes: {},
      rows: { mutation: "failed" },
    };

    expect(planScan(phasesOver(live), REQUEST).missed).toEqual([MISSED[1]]);
  });
});
