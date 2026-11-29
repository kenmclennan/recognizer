import { askerOf, type RunRecord } from "./run-log-record.js";
import type { KilledRun } from "./run-log-repository.js";
import type { RunEntry, RunPhase } from "./run-record.js";

export const RECYCLE_SLACK_MS = 5000;

export const KILLED_REASON = "the run was killed outright";

export interface FiledRun {
  file: string;
  record: RunRecord;
}

function isOpenScan(record: RunRecord): boolean {
  return (
    record.kind === "scan" &&
    record.outcome === "running" &&
    record.finished === null
  );
}

function isStoppedScan(record: RunRecord): boolean {
  return (
    record.kind === "scan" &&
    record.outcome === "stopped" &&
    record.exit === 1 &&
    record.finished !== null
  );
}

export function openScanOf(
  scans: readonly FiledRun[],
  killed: KilledRun,
): FiledRun | null {
  const named = scans.find(
    (one) => one.record.run_id === killed.runId && isOpenScan(one.record),
  );

  if (named !== undefined) {
    return named;
  }

  const earliest = Date.parse(killed.startedAt) - RECYCLE_SLACK_MS;

  return (
    scans.find(
      (one) =>
        one.record.run_id === undefined &&
        Date.parse(one.record.started) >= earliest &&
        isOpenScan(one.record),
    ) ?? null
  );
}

export function settledBefore(
  scans: readonly FiledRun[],
  killed: KilledRun,
): boolean {
  const started = Date.parse(killed.startedAt);
  const records = scans.map((one) => one.record);

  return (
    records.some(
      (record) => record.run_id === killed.runId && isStoppedScan(record),
    ) ||
    records.some(
      (record) =>
        record.run_id === undefined &&
        isStoppedScan(record) &&
        Math.abs(Date.parse(record.started) - started) <= RECYCLE_SLACK_MS,
    )
  );
}

function stoppedEntry(name: string): RunEntry {
  return {
    name,
    command: [],
    status: null,
    outcome: "stopped",
    duration_ms: 0,
    reason: KILLED_REASON,
    stderr: "",
  };
}

export function withStoppedEntries(
  phases: RunPhase[],
  names: string[],
): RunPhase[] {
  const fresh = names.filter(
    (name) =>
      !phases.some((phase) => phase.entries.some((one) => one.name === name)),
  );

  if (fresh.length === 0) {
    return phases;
  }

  const entries = fresh.map(stoppedEntry);
  const sense = phases.find((phase) => phase.phase === "sense");

  return sense === undefined
    ? [...phases, { phase: "sense", entries }]
    : phases.map((phase) =>
        phase === sense
          ? { ...phase, entries: [...phase.entries, ...entries] }
          : phase,
      );
}

export function settledRecord(
  open: RunRecord,
  killed: KilledRun,
  finished: string,
): RunRecord {
  return {
    ...open,
    finished,
    outcome: "stopped",
    exit: 1,
    phases: withStoppedEntries(open.phases ?? [], killed.running),
  };
}

export function killedRecord(killed: KilledRun, finished: string): RunRecord {
  return {
    log_version: 1,
    kind: "scan",
    started: killed.startedAt,
    finished,
    by: askerOf(killed.startedBy, undefined, undefined),
    run_id: killed.runId,
    arguments: ["scan"],
    outcome: "stopped",
    exit: 1,
    phases: withStoppedEntries([], killed.running),
  };
}
