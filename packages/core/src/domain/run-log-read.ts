import { isRunFileName } from "./run-log-names.js";
import type { RunKind, RunRecord } from "./run-log-record.js";
import type { RunEntry } from "./run-record.js";
import { RunId } from "./shared/run-id.value-object.js";

export const HISTORY_KINDS = ["scan", "sense"] as const;

export function isHistoryFileName(name: string): boolean {
  return (
    isRunFileName(name) &&
    HISTORY_KINDS.some((kind) => name.endsWith(`-${kind}.json`))
  );
}

export function isScanFileName(name: string): boolean {
  return isRunFileName(name) && name.endsWith("-scan.json");
}

export function runIdsOf(names: readonly string[], kind?: RunKind): string[] {
  return names
    .filter(isRunFileName)
    .sort()
    .reverse()
    .map((name) => RunId.ofFileName(name))
    .filter((id) => kind === undefined || id.endsWith(`-${kind}`));
}

export interface RunListing {
  id: string;
  kind: RunKind;
  started: string;
  finished: string | null;
  by: string;
  outcome: "ok" | "failed" | "running" | "stopped";
  entries: number;
  failed: number;
}

export function runListingOf(id: string, record: RunRecord): RunListing {
  const entries: RunEntry[] =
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

export interface StoredRun {
  id: string;
  record: RunRecord;
}

export interface SkippedRun {
  id: string;
  message: string;
}

export type RunRead =
  | { status: "found"; run: StoredRun }
  | { status: "not-an-id" }
  | { status: "missing" }
  | { status: "invalid"; message: string };
