import { describe, expect, it } from "vitest";
import {
  backstopStep,
  decideStop,
  openRun,
  type ScanRunRecord,
  type StopFacts,
} from "../../src/index.js";

const run = (over: Partial<ScanRunRecord> = {}): ScanRunRecord => ({
  ...openRun({
    runId: "r1",
    pid: 10,
    pgid: 10,
    startedAt: "2026-11-12T09:00:00.000Z",
    startedBy: "cli",
    repository: "/repo",
    sensors: [],
    describe: false,
    suites: {},
  }),
  ...over,
});

const facts = (over: Partial<StopFacts> = {}): StopFacts => ({
  selfPid: 99,
  runGroup: 10,
  selfGroup: 99,
  ...over,
});

describe("decideStop", () => {
  it("decideStop: owner, own pid and group leadership", () => {
    expect(decideStop(null, facts(), "any")).toBe("none");
    expect(decideStop(run({ phase: "finished" }), facts(), "any")).toBe("none");
    expect(decideStop(run(), facts({ selfPid: 10 }), "any")).toBe("none");
    expect(decideStop(run(), facts(), "app")).toBe("none");

    const app = run({ started_by: "app" });

    expect(decideStop(app, facts(), "app")).toBe("signal-group");
    expect(decideStop(app, facts({ runGroup: 5 }), "any")).toBe("none");
    expect(decideStop(app, facts({ runGroup: 10, selfGroup: 10 }), "any")).toBe(
      "none",
    );
    expect(decideStop(app, facts({ runGroup: null }), "any")).toBe(
      "signal-group",
    );
    expect(decideStop(run({ pgid: 3 }), facts(), "any")).toBe("signal-pid");
    expect(decideStop(run(), facts(), "any")).toBe("signal-group");
  });
});

describe("backstopStep", () => {
  it("backstopStep: release, kill and wait at the bound", () => {
    const first = run();

    expect(backstopStep(first, null, 0, 100, true)).toBe("release");
    expect(backstopStep(first, run({ phase: "stopped" }), 0, 100, true)).toBe(
      "release",
    );
    expect(backstopStep(first, run({ run_id: "r2" }), 0, 100, true)).toBe(
      "release",
    );
    expect(backstopStep(first, run(), 99, 100, true)).toBe("wait");
    expect(backstopStep(first, run(), 99, 100, false)).toBe("wait");
    expect(backstopStep(first, run(), 100, 100, true)).toBe("kill");
    expect(backstopStep(first, run(), 100, 100, false)).toBe("release");
  });
});
