import { describe, expect, it } from "vitest";
import {
  type FiledRun,
  KILLED_REASON,
  KilledRunSettlement,
  RECYCLE_SLACK_MS,
  type RunRecord,
} from "../../src/index.js";

const STARTED = "2026-11-02T09:30:00.000Z";
const START_MS = Date.parse(STARTED);

const KILLED = {
  runId: "run-a",
  startedAt: STARTED,
  startedBy: "ken",
  running: ["tally"],
};

function scan(changes: Partial<RunRecord> = {}): RunRecord {
  return {
    log_version: 1,
    kind: "scan",
    started: STARTED,
    finished: null,
    by: "ken",
    arguments: ["scan"],
    outcome: "running",
    exit: 0,
    phases: [],
    ...changes,
  };
}

function stopped(changes: Partial<RunRecord> = {}): RunRecord {
  return scan({
    finished: "2026-11-02T09:30:05.000Z",
    outcome: "stopped",
    exit: 1,
    ...changes,
  });
}

function filed(file: string, record: RunRecord): FiledRun {
  return { file, record };
}

function at(offsetMs: number): string {
  return new Date(START_MS + offsetMs).toISOString();
}

describe("run-log-settle", () => {
  it("an open scan with the run id is found first", () => {
    const scans = [
      filed("new", scan({ started: at(1000) })),
      filed("old", scan({ run_id: "run-a", started: at(-60_000) })),
    ];

    expect(KilledRunSettlement.of(KILLED).openScanIn(scans)?.file).toBe("old");
  });

  it("an open scan with no run id is found within the recycle slack", () => {
    const inside = [filed("a", scan({ started: at(-RECYCLE_SLACK_MS) }))];
    const outside = [filed("a", scan({ started: at(-RECYCLE_SLACK_MS - 1) }))];

    expect(KilledRunSettlement.of(KILLED).openScanIn(inside)?.file).toBe("a");
    expect(KilledRunSettlement.of(KILLED).openScanIn(outside)).toBeNull();
  });

  it("a stopped record settled before is detected", () => {
    expect(
      KilledRunSettlement.of(KILLED).settledBefore([
        filed("a", stopped({ run_id: "run-a" })),
      ]),
    ).toBe(true);
    expect(
      KilledRunSettlement.of(KILLED).settledBefore([
        filed("a", stopped({ started: at(RECYCLE_SLACK_MS) })),
      ]),
    ).toBe(true);
    expect(
      KilledRunSettlement.of(KILLED).settledBefore([
        filed("a", stopped({ started: at(RECYCLE_SLACK_MS + 1) })),
      ]),
    ).toBe(false);
    expect(
      KilledRunSettlement.of(KILLED).settledBefore([
        filed("a", scan({ run_id: "run-a" })),
      ]),
    ).toBe(false);
  });

  it("withStoppedEntries skips names already present and appends to the sense phase", () => {
    const present = {
      name: "a",
      command: [],
      status: 0,
      outcome: "ok" as const,
      duration_ms: 1,
      stderr: "",
    };
    const phases = [{ phase: "sense" as const, entries: [present] }];
    const result = KilledRunSettlement.of({
      ...KILLED,
      running: ["a", "b"],
    }).withStoppedEntries(phases);

    expect(result).toHaveLength(1);
    expect(result[0]?.entries.map((one) => one.name)).toEqual(["a", "b"]);
    expect(result[0]?.entries[1]).toEqual({
      name: "b",
      command: [],
      status: null,
      outcome: "stopped",
      duration_ms: 0,
      reason: KILLED_REASON,
      stderr: "",
    });

    const extract = [{ phase: "extract" as const, entries: [present] }];
    const appended = KilledRunSettlement.of({
      ...KILLED,
      running: ["b"],
    }).withStoppedEntries(extract);

    expect(appended.map((phase) => phase.phase)).toEqual(["extract", "sense"]);
    expect(
      KilledRunSettlement.of({ ...KILLED, running: ["a"] }).withStoppedEntries(
        phases,
      ),
    ).toBe(phases);
  });

  it("killedRecord and settledRecord match the records settleKilledRun wrote", () => {
    const finished = "2026-11-02T09:31:00.000Z";
    const made = KilledRunSettlement.of({
      ...KILLED,
      startedBy: "  ken  ",
    }).killedRecord(finished);

    expect(made).toMatchObject({
      log_version: 1,
      kind: "scan",
      started: STARTED,
      finished,
      by: "ken",
      run_id: "run-a",
      arguments: ["scan"],
      outcome: "stopped",
      exit: 1,
    });
    expect(made.phases?.[0]?.phase).toBe("sense");

    const settled = KilledRunSettlement.of(KILLED).settledRecord(
      scan({ run_id: "run-a" }),
      finished,
    );

    expect(settled).toMatchObject({
      run_id: "run-a",
      finished,
      outcome: "stopped",
      exit: 1,
    });
    expect(settled.phases?.[0]?.entries[0]?.name).toBe("tally");
  });
});
