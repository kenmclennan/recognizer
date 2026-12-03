import type { RunEntry } from "../shared/run-entry.value-object.js";
import type { RunKind, RunRecord } from "./run-record.value-object.js";

export interface RunListing {
  readonly id: string;
  readonly kind: RunKind;
  readonly started: string;
  readonly finished: string | null;
  readonly by: string;
  readonly outcome: "ok" | "failed" | "running" | "stopped";
  readonly entries: number;
  readonly failed: number;
}

export interface StoredRun {
  readonly id: string;
  readonly record: RunRecord;
}

export interface SkippedRun {
  readonly id: string;
  readonly message: string;
}

export type RunRead =
  | { status: "found"; run: StoredRun }
  | { status: "not-an-id" }
  | { status: "missing" }
  | { status: "invalid"; message: string };

export class RunListings {
  private constructor(
    private readonly id: string,
    private readonly record: RunRecord,
  ) {}

  static of(id: string, record: RunRecord): RunListings {
    return new RunListings(id, record);
  }

  listing(): RunListing {
    const { id, record } = this;
    const entries: readonly RunEntry[] =
      record.phases?.flatMap((phase) => phase.entries) ?? record.entries ?? [];

    return {
      id,
      kind: record.kind,
      started: record.started,
      finished: record.finished,
      by: record.by,
      outcome: record.outcome,
      entries: entries.length,
      failed: entries.filter((entry) => entry.outcome === "failed").length,
    };
  }
}
