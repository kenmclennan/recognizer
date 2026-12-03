import { describe, expect, it } from "vitest";
import {
  type ScanRunRecord,
  ScanRunRecords,
  StopDecision,
  type StopFacts,
} from "../../src/index.js";

const run = (over: Partial<ScanRunRecord> = {}): ScanRunRecord => ({
  ...ScanRunRecords.openRun({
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
    expect(StopDecision.of(facts()).decide(null, "any")).toBe("none");
    expect(
      StopDecision.of(facts()).decide(run({ phase: "finished" }), "any"),
    ).toBe("none");
    expect(StopDecision.of(facts({ selfPid: 10 })).decide(run(), "any")).toBe(
      "none",
    );
    expect(StopDecision.of(facts()).decide(run(), "app")).toBe("none");

    const app = run({ started_by: "app" });

    expect(StopDecision.of(facts()).decide(app, "app")).toBe("signal-group");
    expect(StopDecision.of(facts({ runGroup: 5 })).decide(app, "any")).toBe(
      "none",
    );
    expect(
      StopDecision.of(facts({ runGroup: 10, selfGroup: 10 })).decide(
        app,
        "any",
      ),
    ).toBe("none");
    expect(StopDecision.of(facts({ runGroup: null })).decide(app, "any")).toBe(
      "signal-group",
    );
    expect(StopDecision.of(facts()).decide(run({ pgid: 3 }), "any")).toBe(
      "signal-pid",
    );
    expect(StopDecision.of(facts()).decide(run(), "any")).toBe("signal-group");
  });
});

describe("backstopStep", () => {
  it("backstopStep: release, kill and wait at the bound", () => {
    const first = run();

    expect(StopDecision.of(facts()).backstopStep(first, null, 0, 100)).toBe(
      "release",
    );
    expect(
      StopDecision.of(facts()).backstopStep(
        first,
        run({ phase: "stopped" }),
        0,
        100,
      ),
    ).toBe("release");
    expect(
      StopDecision.of(facts()).backstopStep(
        first,
        run({ run_id: "r2" }),
        0,
        100,
      ),
    ).toBe("release");
    expect(StopDecision.of(facts()).backstopStep(first, run(), 99, 100)).toBe(
      "wait",
    );
    expect(
      StopDecision.of(facts({ runGroup: 5 })).backstopStep(
        first,
        run(),
        99,
        100,
      ),
    ).toBe("wait");
    expect(StopDecision.of(facts()).backstopStep(first, run(), 100, 100)).toBe(
      "kill",
    );
    expect(
      StopDecision.of(facts({ runGroup: 5 })).backstopStep(
        first,
        run(),
        100,
        100,
      ),
    ).toBe("release");
  });
});
