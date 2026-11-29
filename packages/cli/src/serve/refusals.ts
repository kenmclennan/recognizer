import { type Diagnosis, sensorsInEffect } from "@recognizer/core";
import { readDiagnosis } from "../adapters/filesystem/diagnosis-translator.js";
import { RunLogAdapter } from "../adapters/filesystem/run-log-adapter.js";
import { runDocumentOf } from "../adapters/filesystem/run-record-translator.js";
import type { Io } from "../cli.js";
import { manifestPorts } from "../manifest-ports.js";
import type { RunRecord } from "../run-log.js";

export type Refusal = { reason: string; diagnosis?: Diagnosis; at: number };

export type NamedRunFile = { name: string; record: RunRecord };

export function readRunRecordFiles(io: Io, root: string): NamedRunFile[] {
  return new RunLogAdapter(io)
    .recent(root)
    .map(({ name, record }) => ({ name, record: runDocumentOf(record) }));
}

export function readRunRecords(io: Io, root: string): RunRecord[] {
  return readRunRecordFiles(io, root).map(({ record }) => record);
}

function senseEntries(record: RunRecord) {
  if (record.kind === "sense") {
    return record.entries ?? [];
  }

  if (record.kind !== "scan") {
    return [];
  }

  return (record.phases ?? [])
    .filter((phase) => phase.phase === "sense")
    .flatMap((phase) => phase.entries);
}

export function registeredNames(io: Io, _root: string): string[] {
  try {
    return sensorsInEffect(manifestPorts(io)).map(({ name }) => name);
  } catch {
    return [];
  }
}

export function describerRegistered(io: Io): boolean {
  try {
    return manifestPorts(io).registrations.entries().describer !== null;
  } catch {
    return false;
  }
}

export function refusalsOf(
  records: RunRecord[],
  registered: string[],
  modifiedMs: (name: string) => number | null,
): Record<string, Refusal> {
  const found: Record<string, Refusal> = {};

  for (const name of registered) {
    for (const record of records) {
      const entry = senseEntries(record).find((one) => one.name === name);

      if (entry === undefined) {
        continue;
      }

      if (entry.outcome === "failed") {
        const at = Date.parse(record.finished ?? record.started);
        const modified = modifiedMs(name);
        const diagnosis = readDiagnosis(entry.diagnosis);

        if (!Number.isNaN(at) && (modified == null || at > modified)) {
          found[name] = {
            reason: entry.reason ?? "failed",
            ...(diagnosis === null ? {} : { diagnosis }),
            at,
          };
        }
      }

      break;
    }
  }

  return found;
}
