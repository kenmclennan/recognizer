import type { RunEntry, RunPhase } from "../shared/run-entry.value-object.js";
import type { KilledRun } from "./run-log.repository.js";
import { RunAsker, type RunRecord } from "./run-record.value-object.js";

export const RECYCLE_SLACK_MS = 5000;

export const KILLED_REASON = "the run was killed outright";

export interface FiledRun {
  readonly file: string;
  readonly record: RunRecord;
}

export class KilledRunSettlement {
  private constructor(private readonly killed: KilledRun) {}

  static of(killed: KilledRun): KilledRunSettlement {
    return new KilledRunSettlement(killed);
  }

  private isOpenScan(record: RunRecord): boolean {
    return (
      record.kind === "scan" &&
      record.outcome === "running" &&
      record.finished === null
    );
  }

  private isStoppedScan(record: RunRecord): boolean {
    return (
      record.kind === "scan" &&
      record.outcome === "stopped" &&
      record.exit === 1 &&
      record.finished !== null
    );
  }

  openScanIn(scans: readonly FiledRun[]): FiledRun | null {
    const { killed } = this;
    const named = scans.find(
      (one) =>
        one.record.run_id === killed.runId && this.isOpenScan(one.record),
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
          this.isOpenScan(one.record),
      ) ?? null
    );
  }

  settledBefore(scans: readonly FiledRun[]): boolean {
    const { killed } = this;
    const started = Date.parse(killed.startedAt);
    const records = scans.map((one) => one.record);

    return (
      records.some(
        (record) =>
          record.run_id === killed.runId && this.isStoppedScan(record),
      ) ||
      records.some(
        (record) =>
          record.run_id === undefined &&
          this.isStoppedScan(record) &&
          Math.abs(Date.parse(record.started) - started) <= RECYCLE_SLACK_MS,
      )
    );
  }

  private stoppedEntry(name: string): RunEntry {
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

  withStoppedEntries(phases: readonly RunPhase[]): readonly RunPhase[] {
    const names = this.killed.running;
    const fresh = names.filter(
      (name) =>
        !phases.some((phase) => phase.entries.some((one) => one.name === name)),
    );

    if (fresh.length === 0) {
      return phases;
    }

    const entries = fresh.map((name) => this.stoppedEntry(name));
    const sense = phases.find((phase) => phase.phase === "sense");

    return sense === undefined
      ? [...phases, { phase: "sense", entries }]
      : phases.map((phase) =>
          phase === sense
            ? { ...phase, entries: [...phase.entries, ...entries] }
            : phase,
        );
  }

  settledRecord(open: RunRecord, finished: string): RunRecord {
    return {
      ...open,
      finished,
      outcome: "stopped",
      exit: 1,
      phases: this.withStoppedEntries(open.phases ?? []),
    };
  }

  killedRecord(finished: string): RunRecord {
    const { killed } = this;

    return {
      log_version: 1,
      kind: "scan",
      started: killed.startedAt,
      finished,
      by: RunAsker.of(killed.startedBy, undefined, undefined).name(),
      run_id: killed.runId,
      arguments: ["scan"],
      outcome: "stopped",
      exit: 1,
      phases: this.withStoppedEntries([]),
    };
  }
}
