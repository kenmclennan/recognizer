import {
  type EntrySuite,
  type EntryWork,
  type PhaseName,
  RunAsker,
  type RunKind,
  type SkippedPhase,
} from "@recognizer/core";
import type { DocumentDiagnosis } from "./adapters/filesystem/findings-document-types.js";
import type { Io } from "./cli.js";
import { InputError } from "./errors.js";

export type { EntrySuite, EntryWork, PhaseName, RunKind, SkippedPhase };

export interface RunEntry {
  name: string;
  command: string[];
  status: number | null;
  outcome: "ok" | "failed" | "stopped";
  duration_ms: number;
  reason?: string;
  diagnosis?: DocumentDiagnosis;
  stderr: string;
  stderr_truncated?: true;
  modules?: number;
  fixed_ms?: number;
  incomplete?: true;
  work?: EntryWork;
  suites?: EntrySuite[];
}

export type RecordedPhaseName = PhaseName | "structure";

export interface RunPhase {
  phase: RecordedPhaseName;
  entries: RunEntry[];
  duration_ms?: number;
}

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
  structure_ms?: number;
}

export function entriesOf(record: RunRecord): RunEntry[] {
  return (
    record.phases?.flatMap((phase) => phase.entries) ?? record.entries ?? []
  );
}

export function askedBy(io: Io, by: string | undefined): string {
  return RunAsker.of(by, io.env("USER"), io.env("LOGNAME")).name();
}

export function requireBy(by: string | undefined): void {
  if (by !== undefined && by.trim() === "") {
    throw new InputError(["--by needs a name"]);
  }
}
