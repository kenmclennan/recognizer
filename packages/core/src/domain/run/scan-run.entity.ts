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
  readonly version: 6;
  readonly run_id: string;
  readonly pid: number;
  readonly pgid: number | null;
  readonly started_at: string;
  readonly started_by: MarkerOrigin;
  readonly repository: string;
  readonly sensors: readonly string[];
  readonly describe: boolean;
  readonly suites: Readonly<Record<string, string[]>>;
  readonly phase: ScanRunPhase;
  readonly ended_at: string | null;
  readonly exit: number | null;
  readonly gaps: readonly RunGap[];
  readonly failure: RunFailure | null;
  readonly commit: string | null;
  readonly ran: readonly PhaseName[] | null;
  readonly languages: readonly string[] | null;
}

export const GENERIC_REASON = "the scan ended on an error";
export const REFUSED_RUN_EXIT = 4;
export const CRASHED_RUN_EXIT = 2;
export const STOPPED_RUN_EXIT = 143;

export interface ScanRunFacts {
  readonly runId: string;
  readonly pid: number;
  readonly pgid: number | null;
  readonly startedAt: string;
  readonly startedBy: MarkerOrigin;
  readonly repository: string;
  readonly sensors: readonly string[];
  readonly describe: boolean;
  readonly suites: Readonly<Record<string, string[]>>;
}

export class ScanRun {
  static readonly VERSION = 6;
  static readonly ACTIVE_POLL_MS = 250;
  static readonly IDLE_POLL_MS = 1000;

  private constructor(readonly record: ScanRunRecord) {}

  static of(record: ScanRunRecord): ScanRun {
    return new ScanRun(record);
  }

  static open(facts: ScanRunFacts): ScanRun {
    return new ScanRun({
      version: ScanRun.VERSION,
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
      languages: null,
    });
  }

  isActive(): boolean {
    return this.record.phase === "checking" || this.record.phase === "running";
  }

  acceptsAnswer(): boolean {
    return this.record.phase === "running";
  }

  isSameRun(other: ScanRun): boolean {
    return this.record.run_id === other.record.run_id;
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

  running(): ScanRun {
    return this.changed({ phase: "running" });
  }

  detected(languages: readonly string[]): ScanRun {
    return this.changed({ languages: [...languages] });
  }

  detectedLanguages(): readonly string[] | null {
    return this.record.languages;
  }

  refused(
    gaps: readonly RunGap[],
    summary: RunSummary,
    endedAt: string,
  ): ScanRun {
    return this.changed({
      phase: "refused",
      gaps,
      ended_at: endedAt,
      exit: REFUSED_RUN_EXIT,
      commit: summary.commit,
      ran: summary.ran,
    });
  }

  ended(
    exit: number,
    failure: RunFailure | null,
    summary: RunSummary,
    endedAt: string,
  ): ScanRun {
    const recorded = { commit: summary.commit, ran: summary.ran };

    if (failure === null && exit === 0) {
      return this.changed({
        phase: "finished",
        ended_at: endedAt,
        exit,
        ...recorded,
      });
    }

    return this.changed({
      phase: "failed",
      ended_at: endedAt,
      exit,
      failure:
        failure === null
          ? null
          : { ...failure, reason: BoundedText.of(failure.reason).reason() },
      ...recorded,
    });
  }

  crashed(text: string | null, endedAt: string): ScanRun {
    return this.changed({
      phase: "failed",
      ended_at: endedAt,
      exit: CRASHED_RUN_EXIT,
      failure: {
        sensor: "scan",
        suite: null,
        code: null,
        reason: BoundedText.of(text ?? GENERIC_REASON).reason(),
      },
    });
  }

  stopped(exit: number, endedAt: string): ScanRun {
    return this.changed({ phase: "stopped", ended_at: endedAt, exit });
  }

  settledKilled(endedAt: string): ScanRun {
    return this.changed({ phase: "stopped", ended_at: endedAt });
  }

  private changed(changes: Partial<ScanRunRecord>): ScanRun {
    return this.isActive() ? new ScanRun({ ...this.record, ...changes }) : this;
  }
}
