import type { RunListing, RunRead, SkippedRun } from "./run-log-read.js";
import type { RunKind, RunRecord } from "./run-log-record.js";
import type { RunEntry, RunPhase, SkippedPhase } from "./run-record.js";

export interface RunLog {
  skip(phase: SkippedPhase): void;
  update(phases: RunPhase[]): void;
  finish(phases: RunPhase[], failed: boolean, analysisMs?: number): void;
  stop(phases: RunPhase[], analysisMs?: number): void;
  id(): string;
}

export interface DescribeLog {
  update(entries: RunEntry[]): void;
  finish(entries: RunEntry[], crashed?: boolean): void;
  stop(entries: RunEntry[]): void;
}

export interface KilledRun {
  runId: string;
  startedAt: string;
  startedBy: string;
  running: string[];
}

export interface RunLogRepository {
  open(
    root: string,
    startedAt: number,
    by: string | undefined,
    invocation: string[],
    runId: string | undefined,
  ): RunLog;
  openDescribe(
    root: string,
    startedAt: number,
    by: string | undefined,
    invocation: string[],
  ): DescribeLog;
  settleKilled(root: string, killed: KilledRun): void;
  record(root: string, record: RunRecord): string | null;
  list(
    root: string,
    kind?: RunKind,
  ): { runs: RunListing[]; skipped: SkippedRun[] };
  read(root: string, id: string): RunRead;
  latest(root: string, kind?: RunKind): RunRead | null;
  recent(root: string): { name: string; record: RunRecord }[];
}
