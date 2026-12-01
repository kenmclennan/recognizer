import { boundReason } from "../run-log-record.js";
import { RECYCLE_SLACK_MS } from "../run-log-settle.js";
import type { PhaseName, RunFailure, RunSummary } from "../run-record.js";
import type { ProcessStart } from "./process-starts.js";
import type { RunGap } from "./run.js";

export type MarkerOrigin = "cli" | "app";

export type ScanRunPhase =
  | "checking"
  | "refused"
  | "running"
  | "finished"
  | "failed"
  | "stopped";

export interface ScanRunRecord {
  version: 5;
  run_id: string;
  pid: number;
  pgid: number | null;
  started_at: string;
  started_by: MarkerOrigin;
  repository: string;
  sensors: string[];
  describe: boolean;
  suites: Record<string, string[]>;
  phase: ScanRunPhase;
  ended_at: string | null;
  exit: number | null;
  gaps: RunGap[];
  failure: RunFailure | null;
  commit: string | null;
  ran: PhaseName[] | null;
}

export const GENERIC_REASON = "the scan ended on an error";
export const REFUSED_RUN_EXIT = 4;
export const CRASHED_RUN_EXIT = 2;
export const STOPPED_RUN_EXIT = 143;

export function isActive(record: ScanRunRecord | null): boolean {
  return (
    record !== null &&
    (record.phase === "checking" || record.phase === "running")
  );
}

export function acceptsAnswer(record: ScanRunRecord): boolean {
  return record.phase === "running";
}

export function isLiveOwner(
  record: ScanRunRecord,
  start: ProcessStart,
): boolean {
  return isActive(record) && start.kind !== "gone";
}

export function isHeldBy(record: ScanRunRecord, start: ProcessStart): boolean {
  if (!isLiveOwner(record, start)) {
    return false;
  }

  if (start.kind === "unknown") {
    return true;
  }

  const recorded = Date.parse(record.started_at);

  if (Number.isNaN(recorded)) {
    return true;
  }

  return (
    (start as { kind: "started"; atMs: number }).atMs <=
    recorded + RECYCLE_SLACK_MS
  );
}

export function openRun(facts: {
  runId: string;
  pid: number;
  pgid: number | null;
  startedAt: string;
  startedBy: MarkerOrigin;
  repository: string;
  sensors: string[];
  describe: boolean;
  suites: Record<string, string[]>;
}): ScanRunRecord {
  return {
    version: 5,
    run_id: facts.runId,
    pid: facts.pid,
    pgid: facts.pgid,
    started_at: facts.startedAt,
    started_by: facts.startedBy,
    repository: facts.repository,
    sensors: facts.sensors,
    describe: facts.describe,
    suites: facts.suites,
    phase: "checking",
    ended_at: null,
    exit: null,
    gaps: [],
    failure: null,
    commit: null,
    ran: null,
  };
}

export function markRunning(record: ScanRunRecord): ScanRunRecord {
  return { ...record, phase: "running" };
}

export function markRefused(
  record: ScanRunRecord,
  gaps: RunGap[],
  summary: RunSummary,
  endedAt: string,
): ScanRunRecord {
  return {
    ...record,
    phase: "refused",
    gaps,
    ended_at: endedAt,
    exit: REFUSED_RUN_EXIT,
    commit: summary.commit,
    ran: summary.ran,
  };
}

export function markEnded(
  record: ScanRunRecord,
  exit: number,
  failure: RunFailure | null,
  summary: RunSummary,
  endedAt: string,
): ScanRunRecord {
  const recorded = { commit: summary.commit, ran: summary.ran };

  if (failure === null && exit === 0) {
    return {
      ...record,
      phase: "finished",
      ended_at: endedAt,
      exit,
      ...recorded,
    };
  }

  return {
    ...record,
    phase: "failed",
    ended_at: endedAt,
    exit,
    failure:
      failure === null
        ? null
        : { ...failure, reason: boundReason(failure.reason) },
    ...recorded,
  };
}

export function markCrashed(
  record: ScanRunRecord,
  text: string | null,
  endedAt: string,
): ScanRunRecord {
  return {
    ...record,
    phase: "failed",
    ended_at: endedAt,
    exit: CRASHED_RUN_EXIT,
    failure: {
      sensor: "scan",
      suite: null,
      code: null,
      reason: boundReason(text ?? GENERIC_REASON),
    },
  };
}

export function markStopped(
  record: ScanRunRecord,
  exit: number,
  endedAt: string,
): ScanRunRecord {
  return { ...record, phase: "stopped", ended_at: endedAt, exit };
}

export function markSettledKilled(
  record: ScanRunRecord,
  endedAt: string,
): ScanRunRecord {
  return { ...record, phase: "stopped", ended_at: endedAt };
}
