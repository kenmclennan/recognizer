import type { Diagnosis } from "./diagnosis.js";
import type {
  EntrySuite,
  EntryWork,
  RunEntry,
  RunPhase,
  SkippedPhase,
} from "./run-record.js";

export type RunKind = "scan" | "sense" | "describe" | "measure" | "setup";

export interface RunRecord {
  log_version: 1;
  kind: RunKind;
  started: string;
  finished: string | null;
  by: string;
  run_id?: string;
  arguments: string[];
  outcome: "ok" | "failed" | "running" | "stopped";
  exit: 0 | 1;
  entries?: RunEntry[];
  phases?: RunPhase[];
  skipped?: SkippedPhase[];
  analysis_ms?: number;
}

export interface EntryTiming {
  command: string[];
  status: number | null;
  stderr: string;
  duration_ms: number;
  reason?: string;
  stopped?: boolean;
  diagnosis?: Diagnosis;
  modules?: number;
  fixed_ms?: number;
  incomplete?: boolean;
  work?: EntryWork;
  suites?: EntrySuite[];
}

export const STDERR_LIMIT = 8192;

export const REASON_LIMIT = 8192;

export function boundReason(text: string): string {
  const trimmed = text.trimEnd();

  if (trimmed.length <= REASON_LIMIT) {
    return trimmed;
  }

  let start = trimmed.length - REASON_LIMIT;
  const first = trimmed.charCodeAt(start);

  if (first >= 0xdc00 && first <= 0xdfff) {
    start += 1;
  }

  return trimmed.slice(start);
}

const BY_LIMIT = 64;

export function boundStderr(stderr: string): {
  stderr: string;
  truncated: boolean;
} {
  const trimmed = stderr.trimEnd();

  return trimmed.length > STDERR_LIMIT
    ? { stderr: trimmed.slice(trimmed.length - STDERR_LIMIT), truncated: true }
    : { stderr: trimmed, truncated: false };
}

export function askerOf(
  by: string | undefined,
  user: string | undefined,
  login: string | undefined,
): string {
  if (by !== undefined) {
    return by.trim().slice(0, BY_LIMIT);
  }

  return user !== undefined && user !== ""
    ? user
    : login !== undefined && login !== ""
      ? login
      : "unknown";
}

export function entryFrom(name: string, timing: EntryTiming): RunEntry {
  const { stderr, truncated } = boundStderr(timing.stderr);
  const ok = timing.reason === undefined;
  const entry: RunEntry = {
    name,
    command: timing.command,
    status: timing.status,
    outcome: ok ? "ok" : timing.stopped === true ? "stopped" : "failed",
    duration_ms: timing.duration_ms,
    stderr,
  };

  if (timing.reason !== undefined) {
    entry.reason = timing.reason;
  }

  if (timing.diagnosis !== undefined) {
    entry.diagnosis = timing.diagnosis;
  }

  if (truncated) {
    entry.stderr_truncated = true;
  }

  if (timing.modules !== undefined) {
    entry.modules = timing.modules;
  }

  if (timing.fixed_ms !== undefined) {
    entry.fixed_ms = timing.fixed_ms;
  }

  if (timing.incomplete === true) {
    entry.incomplete = true;
  }

  if (timing.work !== undefined) {
    entry.work = timing.work;
  }

  if (timing.suites !== undefined && timing.suites.length > 0) {
    entry.suites = timing.suites;
  }

  return entry;
}

export function finishedRecord(input: {
  kind: RunKind;
  startedAt: number;
  finishedAt: number;
  by: string;
  arguments: string[];
  entries: RunEntry[];
  crashed?: boolean;
  stopped?: boolean;
}): RunRecord {
  const stopped = input.stopped === true;
  const failed =
    input.crashed === true ||
    input.entries.some((entry) => entry.outcome === "failed");

  return {
    log_version: 1,
    kind: input.kind,
    started: new Date(input.startedAt).toISOString(),
    finished: new Date(input.finishedAt).toISOString(),
    by: input.by,
    arguments: input.arguments,
    outcome: stopped ? "stopped" : failed ? "failed" : "ok",
    exit: stopped || failed ? 1 : 0,
    entries: input.entries,
  };
}

export function runningRecord(input: {
  kind: RunKind;
  startedAt: number;
  by: string;
  arguments: string[];
  entries: RunEntry[];
}): RunRecord {
  return {
    log_version: 1,
    kind: input.kind,
    started: new Date(input.startedAt).toISOString(),
    finished: null,
    by: input.by,
    arguments: input.arguments,
    outcome: "running",
    exit: 0,
    entries: input.entries,
  };
}

export function phasedRecord(input: {
  startedAt: number;
  finishedAt: number | null;
  by: string;
  arguments: string[];
  phases: RunPhase[];
  skipped: SkippedPhase[];
  refused?: boolean;
  analysisMs?: number;
  stopped?: boolean;
  runId?: string;
}): RunRecord {
  const running = input.finishedAt === null;
  const stopped = input.stopped === true;
  const failed =
    input.refused === true ||
    input.phases.some((phase) =>
      phase.entries.some((entry) => entry.outcome === "failed"),
    );

  return {
    log_version: 1,
    kind: "scan",
    started: new Date(input.startedAt).toISOString(),
    finished:
      input.finishedAt === null
        ? null
        : new Date(input.finishedAt).toISOString(),
    by: input.by,
    ...(input.runId === undefined ? {} : { run_id: input.runId }),
    arguments: input.arguments,
    outcome: running
      ? "running"
      : stopped
        ? "stopped"
        : failed
          ? "failed"
          : "ok",
    exit: running ? 0 : stopped || failed ? 1 : 0,
    phases: input.phases,
    ...(input.skipped.length === 0 ? {} : { skipped: [...input.skipped] }),
    ...(input.analysisMs === undefined
      ? {}
      : { analysis_ms: input.analysisMs }),
  };
}
