import type { RepositoryRoot } from "../shared/repository-root.value-object.js";
import type {
  RunEntry,
  RunPhase,
  SkippedPhase,
} from "../shared/run-entry.value-object.js";
import type { RunId } from "../shared/run-id.value-object.js";
import type { Invocation } from "./invocation.value-object.js";
import type {
  RunListing,
  RunRead,
  SkippedRun,
} from "./run-listing.value-object.js";
import type { RunKind, RunRecord } from "./run-record.value-object.js";

export interface RunLog {
  skip(phase: SkippedPhase): void;
  update(phases: RunPhase[]): void;
  finish(phases: RunPhase[], failed: boolean): void;
  stop(phases: RunPhase[]): void;
  id(): string;
}

export interface DescribeLog {
  update(entries: RunEntry[]): void;
  finish(entries: RunEntry[], crashed?: boolean): void;
  stop(entries: RunEntry[]): void;
}

export interface KilledRun {
  readonly runId: string;
  readonly startedAt: string;
  readonly startedBy: string;
  readonly running: readonly string[];
}

export interface RunLogRepository {
  open(
    root: RepositoryRoot,
    startedAt: number,
    by: string | undefined,
    invocation: Invocation,
    runId: string | undefined,
  ): RunLog;
  openDescribe(
    root: RepositoryRoot,
    startedAt: number,
    by: string | undefined,
    invocation: Invocation,
  ): DescribeLog;
  settleKilled(root: RepositoryRoot, killed: KilledRun): void;
  record(root: RepositoryRoot, record: RunRecord): Error | null;
  list(
    root: RepositoryRoot,
    kind?: RunKind,
  ): { runs: RunListing[]; skipped: SkippedRun[] };
  read(root: RepositoryRoot, id: RunId): RunRead;
  latest(root: RepositoryRoot, kind?: RunKind): RunRead | null;
  recent(root: RepositoryRoot): { name: string; record: RunRecord }[];
}
