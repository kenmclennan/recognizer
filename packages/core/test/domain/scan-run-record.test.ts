import { describe, expect, it } from "vitest";
import {
  type ProcessStart,
  REASON_LIMIT,
  type ScanRunPhase,
  type ScanRunRecord,
  ScanRunRecords,
} from "../../src/index.js";

const record = (over: Partial<ScanRunRecord> = {}): ScanRunRecord => ({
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

const startedAt = (clock: string): ProcessStart => ({
  kind: "started",
  atMs: Date.parse(`2026-11-12T${clock}.000Z`),
});

const PHASES: [ScanRunPhase, boolean][] = [
  ["checking", true],
  ["refused", false],
  ["running", true],
  ["finished", false],
  ["failed", false],
  ["stopped", false],
];

const SUMMARY = { commit: "abc", ran: ["extract" as const] };

describe("isActive", () => {
  it("is true for exactly checking and running", () => {
    expect(PHASES).toHaveLength(6);

    for (const [phase, active] of PHASES) {
      expect(ScanRunRecords.of(record({ phase })).isActive()).toBe(active);
    }
  });
});

describe("acceptsAnswer", () => {
  it("is true only for running", () => {
    for (const [phase] of PHASES) {
      expect(ScanRunRecords.of(record({ phase })).acceptsAnswer()).toBe(
        phase === "running",
      );
    }
  });
});

describe("isHeldBy", () => {
  it("isHeldBy: a start more than five seconds after the record is a recycled pid", () => {
    const base = record();

    expect(ScanRunRecords.of(base).isHeldBy(startedAt("09:00:00"))).toBe(true);
    expect(ScanRunRecords.of(base).isHeldBy(startedAt("08:00:00"))).toBe(true);
    expect(ScanRunRecords.of(base).isHeldBy(startedAt("09:00:05"))).toBe(true);
    expect(ScanRunRecords.of(base).isHeldBy(startedAt("09:00:06"))).toBe(false);
    expect(ScanRunRecords.of(base).isHeldBy(startedAt("09:00:10"))).toBe(false);

    const late = record({ started_at: "2026-11-12T09:00:00.900Z" });

    expect(ScanRunRecords.of(late).isHeldBy(startedAt("09:00:05"))).toBe(true);
    expect(ScanRunRecords.of(late).isHeldBy(startedAt("09:00:06"))).toBe(false);
  });

  it("isHeldBy: gone, unknown and unparseable started_at", () => {
    expect(ScanRunRecords.of(record()).isHeldBy({ kind: "gone" })).toBe(false);
    expect(ScanRunRecords.of(record()).isHeldBy({ kind: "unknown" })).toBe(
      true,
    );
    expect(
      ScanRunRecords.of(record({ started_at: "nonsense" })).isHeldBy(
        startedAt("09:00:10"),
      ),
    ).toBe(true);
  });

  it("is false for a phase that is not active whatever the start", () => {
    for (const [phase, active] of PHASES) {
      if (!active) {
        expect(
          ScanRunRecords.of(record({ phase })).isHeldBy({ kind: "unknown" }),
        ).toBe(false);
        expect(
          ScanRunRecords.of(record({ phase })).isHeldBy(startedAt("09:00:00")),
        ).toBe(false);
      }
    }
  });
});

describe("isLiveOwner", () => {
  it("isLiveOwner: ignores the start time", () => {
    const yearLater: ProcessStart = {
      kind: "started",
      atMs: Date.parse("2027-11-12T09:00:00.000Z"),
    };

    expect(ScanRunRecords.of(record()).isLiveOwner({ kind: "gone" })).toBe(
      false,
    );
    expect(ScanRunRecords.of(record()).isLiveOwner({ kind: "unknown" })).toBe(
      true,
    );
    expect(ScanRunRecords.of(record()).isLiveOwner(yearLater)).toBe(true);
    expect(
      ScanRunRecords.of(record({ phase: "finished" })).isLiveOwner(yearLater),
    ).toBe(false);
  });
});

describe("transitions", () => {
  it("markEnded: finished or failed with a bounded reason", () => {
    const base = record({ phase: "running" });
    const done = ScanRunRecords.of(base).markEnded(0, null, SUMMARY, "t");

    expect(done.phase).toBe("finished");
    expect(done.exit).toBe(0);
    expect(done.commit).toBe("abc");
    expect(done.ended_at).toBe("t");

    const failedByExit = ScanRunRecords.of(base).markEnded(
      1,
      null,
      SUMMARY,
      "t",
    );

    expect(failedByExit.phase).toBe("failed");
    expect(failedByExit.failure).toBeNull();

    const failure = {
      sensor: "s",
      suite: null,
      code: null,
      reason: "x".repeat(600 + REASON_LIMIT),
    };
    const failed = ScanRunRecords.of(base).markEnded(0, failure, SUMMARY, "t");

    expect(failed.phase).toBe("failed");
    expect(failed.failure?.reason).toHaveLength(REASON_LIMIT);
    expect(base.phase).toBe("running");
    expect(failed).not.toBe(base);
  });

  it("markRefused, markCrashed, markStopped and markSettledKilled", () => {
    const base = record();
    const gaps = [{ kind: "x" }] as unknown as ScanRunRecord["gaps"];
    const refused = ScanRunRecords.of(base).markRefused(gaps, SUMMARY, "t");

    expect(refused).toMatchObject({
      phase: "refused",
      exit: 4,
      gaps,
      commit: "abc",
      ran: ["extract"],
      ended_at: "t",
    });

    const crashed = ScanRunRecords.of(base).markCrashed(null, "t");

    expect(crashed).toMatchObject({ phase: "failed", exit: 2, ended_at: "t" });
    expect(crashed.failure?.reason).toBe("the scan ended on an error");
    expect(
      ScanRunRecords.of(base).markCrashed("boom", "t").failure?.reason,
    ).toBe("boom");

    expect(ScanRunRecords.of(base).markStopped(143, "t")).toMatchObject({
      phase: "stopped",
      exit: 143,
      ended_at: "t",
    });

    const settled = ScanRunRecords.of(base).markSettledKilled("t");

    expect(settled).toMatchObject({
      phase: "stopped",
      ended_at: "t",
      exit: null,
    });
    expect(ScanRunRecords.of(base).markRunning().phase).toBe("running");

    for (const result of [
      refused,
      crashed,
      settled,
      ScanRunRecords.of(base).markRunning(),
    ]) {
      expect(result).not.toBe(base);
    }

    expect(base.phase).toBe("checking");
  });
});
