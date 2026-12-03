import { describe, expect, it } from "vitest";
import {
  type ProcessStart,
  REASON_LIMIT,
  ScanRun,
  type ScanRunPhase,
  type ScanRunRecord,
} from "../../src/index.js";

const record = (over: Partial<ScanRunRecord> = {}): ScanRunRecord => ({
  ...ScanRun.open({
    runId: "r1",
    pid: 10,
    pgid: 10,
    startedAt: "2026-11-12T09:00:00.000Z",
    startedBy: "cli",
    repository: "/repo",
    sensors: [],
    describe: false,
    suites: {},
  }).record,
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
      expect(ScanRun.of(record({ phase })).isActive()).toBe(active);
    }
  });
});

describe("acceptsAnswer", () => {
  it("is true only for running", () => {
    for (const [phase] of PHASES) {
      expect(ScanRun.of(record({ phase })).acceptsAnswer()).toBe(
        phase === "running",
      );
    }
  });
});

describe("isHeldBy", () => {
  it("isHeldBy: a start more than five seconds after the record is a recycled pid", () => {
    const base = record();

    expect(ScanRun.of(base).isHeldBy(startedAt("09:00:00"))).toBe(true);
    expect(ScanRun.of(base).isHeldBy(startedAt("08:00:00"))).toBe(true);
    expect(ScanRun.of(base).isHeldBy(startedAt("09:00:05"))).toBe(true);
    expect(ScanRun.of(base).isHeldBy(startedAt("09:00:06"))).toBe(false);
    expect(ScanRun.of(base).isHeldBy(startedAt("09:00:10"))).toBe(false);

    const late = record({ started_at: "2026-11-12T09:00:00.900Z" });

    expect(ScanRun.of(late).isHeldBy(startedAt("09:00:05"))).toBe(true);
    expect(ScanRun.of(late).isHeldBy(startedAt("09:00:06"))).toBe(false);
  });

  it("isHeldBy: gone, unknown and unparseable started_at", () => {
    expect(ScanRun.of(record()).isHeldBy({ kind: "gone" })).toBe(false);
    expect(ScanRun.of(record()).isHeldBy({ kind: "unknown" })).toBe(true);
    expect(
      ScanRun.of(record({ started_at: "nonsense" })).isHeldBy(
        startedAt("09:00:10"),
      ),
    ).toBe(true);
  });

  it("is false for a phase that is not active whatever the start", () => {
    for (const [phase, active] of PHASES) {
      if (!active) {
        expect(
          ScanRun.of(record({ phase })).isHeldBy({ kind: "unknown" }),
        ).toBe(false);
        expect(
          ScanRun.of(record({ phase })).isHeldBy(startedAt("09:00:00")),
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

    expect(ScanRun.of(record()).isLiveOwner({ kind: "gone" })).toBe(false);
    expect(ScanRun.of(record()).isLiveOwner({ kind: "unknown" })).toBe(true);
    expect(ScanRun.of(record()).isLiveOwner(yearLater)).toBe(true);
    expect(
      ScanRun.of(record({ phase: "finished" })).isLiveOwner(yearLater),
    ).toBe(false);
  });
});

describe("transitions", () => {
  it("ended: finished or failed with a bounded reason", () => {
    const base = ScanRun.of(record({ phase: "running" }));
    const done = base.ended(0, null, SUMMARY, "t").record;

    expect(done.phase).toBe("finished");
    expect(done.exit).toBe(0);
    expect(done.commit).toBe("abc");
    expect(done.ended_at).toBe("t");

    const failedByExit = base.ended(1, null, SUMMARY, "t").record;

    expect(failedByExit.phase).toBe("failed");
    expect(failedByExit.failure).toBeNull();

    const failure = {
      sensor: "s",
      suite: null,
      code: null,
      reason: "x".repeat(600 + REASON_LIMIT),
    };
    const failed = base.ended(0, failure, SUMMARY, "t").record;

    expect(failed.phase).toBe("failed");
    expect(failed.failure?.reason).toHaveLength(REASON_LIMIT);
    expect(base.record.phase).toBe("running");
    expect(failed).not.toBe(base.record);
  });

  it("refused, crashed, stopped and settledKilled", () => {
    const base = ScanRun.of(record());
    const gaps = [{ kind: "x" }] as unknown as ScanRunRecord["gaps"];
    const refused = base.refused(gaps, SUMMARY, "t");

    expect(refused.record).toMatchObject({
      phase: "refused",
      exit: 4,
      gaps,
      commit: "abc",
      ran: ["extract"],
      ended_at: "t",
    });

    const crashed = base.crashed(null, "t");

    expect(crashed.record).toMatchObject({
      phase: "failed",
      exit: 2,
      ended_at: "t",
    });
    expect(crashed.record.failure?.reason).toBe("the scan ended on an error");
    expect(base.crashed("boom", "t").record.failure?.reason).toBe("boom");

    expect(base.stopped(143, "t").record).toMatchObject({
      phase: "stopped",
      exit: 143,
      ended_at: "t",
    });

    const settled = base.settledKilled("t");

    expect(settled.record).toMatchObject({
      phase: "stopped",
      ended_at: "t",
      exit: null,
    });
    expect(base.running().record.phase).toBe("running");

    for (const result of [refused, crashed, settled, base.running()]) {
      expect(result).not.toBe(base);
    }

    expect(base.record.phase).toBe("checking");
  });

  it("a run that has ended ignores every later change", () => {
    for (const [phase, active] of PHASES) {
      if (!active) {
        const ended = ScanRun.of(record({ phase }));

        for (const next of [
          ended.running(),
          ended.refused([], SUMMARY, "t"),
          ended.ended(0, null, SUMMARY, "t"),
          ended.crashed("boom", "t"),
          ended.stopped(143, "t"),
          ended.settledKilled("t"),
        ]) {
          expect(next).toBe(ended);
        }
      }
    }
  });

  it("isSameRun compares the run id", () => {
    const one = ScanRun.of(record());

    expect(one.isSameRun(one.running())).toBe(true);
    expect(one.isSameRun(ScanRun.of(record({ run_id: "r2" })))).toBe(false);
  });
});
