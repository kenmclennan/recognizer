import type {
  PhaseName,
  RunFailure,
  RunSummary,
} from "../shared/run-entry.value-object.js";
import { RECYCLE_SLACK_MS } from "./killed-run-settlement.value-object.js";
import type { ProcessStart } from "./process-starts.port.js";
import type { RunGap } from "./run.entity.js";
import { BoundedText } from "./run-record.value-object.js";

export type MarkerOrigin = "cli" | "app";

export type ScanRunPhase =
  | "checking"
  | "refused"
  | "running"
  | "finished"
  | "failed"
  | "stopped";

export interface ScanRunRecord {
  readonly version: 5;
  readonly run_id: string;
  readonly pid: number;
  readonly pgid: number | null;
  readonly started_at: string;
  readonly started_by: MarkerOrigin;
  readonly repository: string;
  readonly sensors: string[];
  readonly describe: boolean;
  readonly suites: Record<string, string[]>;
  readonly phase: ScanRunPhase;
  readonly ended_at: string | null;
  readonly exit: number | null;
  readonly gaps: RunGap[];
  readonly failure: RunFailure | null;
  readonly commit: string | null;
  readonly ran: PhaseName[] | null;
}

export const GENERIC_REASON = "the scan ended on an error";
export const REFUSED_RUN_EXIT = 4;
export const CRASHED_RUN_EXIT = 2;
export const STOPPED_RUN_EXIT = 143;

export class ScanRunRecords {
  private constructor(readonly record: ScanRunRecord) {}

  static of(record: ScanRunRecord): ScanRunRecords {
    return new ScanRunRecords(record);
  }

  isActive(): boolean {
    return this.record.phase === "checking" || this.record.phase === "running";
  }

  acceptsAnswer(): boolean {
    return this.record.phase === "running";
  }

  isLiveOwner(start: ProcessStart): boolean {
    return this.isActive() && start.kind !== "gone";
  }

  isHeldBy(start: ProcessStart): boolean {
    if (!this.isLiveOwner(start)) {
      return false;
    }

    if (start.kind === "unknown") {
      return true;
    }

    const recorded = Date.parse(this.record.started_at);

    if (Number.isNaN(recorded)) {
      return true;
    }

    return (
      (start as { kind: "started"; atMs: number }).atMs <=
      recorded + RECYCLE_SLACK_MS
    );
  }

  static openRun(facts: {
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

  markRunning(): ScanRunRecord {
    return { ...this.record, phase: "running" };
  }

  markRefused(
    gaps: RunGap[],
    summary: RunSummary,
    endedAt: string,
  ): ScanRunRecord {
    const { record } = this;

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

  markEnded(
    exit: number,
    failure: RunFailure | null,
    summary: RunSummary,
    endedAt: string,
  ): ScanRunRecord {
    const { record } = this;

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
          : { ...failure, reason: BoundedText.of(failure.reason).reason() },
      ...recorded,
    };
  }

  markCrashed(text: string | null, endedAt: string): ScanRunRecord {
    const { record } = this;

    return {
      ...record,
      phase: "failed",
      ended_at: endedAt,
      exit: CRASHED_RUN_EXIT,
      failure: {
        sensor: "scan",
        suite: null,
        code: null,
        reason: BoundedText.of(text ?? GENERIC_REASON).reason(),
      },
    };
  }

  markStopped(exit: number, endedAt: string): ScanRunRecord {
    const { record } = this;

    return { ...record, phase: "stopped", ended_at: endedAt, exit };
  }

  markSettledKilled(endedAt: string): ScanRunRecord {
    const { record } = this;

    return { ...record, phase: "stopped", ended_at: endedAt };
  }
}
