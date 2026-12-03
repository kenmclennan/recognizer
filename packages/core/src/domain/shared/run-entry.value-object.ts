import type { Diagnosis } from "../analysis/diagnosis.value-object.js";

export type PhaseName = "extract" | "describe" | "measure" | "sense";

export interface RunEntry {
  readonly name: string;
  readonly command: string[];
  readonly status: number | null;
  readonly outcome: "ok" | "failed" | "stopped";
  readonly duration_ms: number;
  readonly reason?: string;
  readonly diagnosis?: Diagnosis;
  readonly stderr: string;
  readonly stderr_truncated?: true;
  readonly modules?: number;
  readonly fixed_ms?: number;
  readonly incomplete?: true;
  readonly work?: EntryWork;
  readonly suites?: EntrySuite[];
}

export interface EntryWork {
  readonly unit: string;
  readonly performed: number;
}

export interface EntrySuite {
  readonly name: string;
  readonly duration_ms: number;
}

export interface RunPhase {
  readonly phase: PhaseName;
  readonly entries: RunEntry[];
  readonly duration_ms?: number;
}

export interface EventEntry {
  readonly name: string;
  readonly outcome: "ok" | "failed" | "stopped";
  readonly reason?: string;
  readonly diagnosis?: Diagnosis;
  readonly modules?: number;
  readonly edges?: number;
}

export interface SkippedPhase {
  readonly phase: string;
  readonly reason: string;
}

export interface RunSummary {
  readonly commit: string | null;
  readonly ran: PhaseName[];
}

export interface RunFailure {
  readonly sensor: string;
  readonly suite: string | null;
  readonly code: string | null;
  readonly reason: string;
}
