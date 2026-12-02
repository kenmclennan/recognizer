import {
  RepositoryRoot,
  type RunRecord,
  SensorRegistrations,
} from "@recognizer/core";
import { RunLogAdapter } from "../adapters/filesystem/run-log-adapter.js";
import type { Io } from "../cli.js";
import { manifestPorts } from "../manifest-ports.js";

export type NamedRunFile = { name: string; record: RunRecord };

export function readRunRecordFiles(io: Io, root: string): NamedRunFile[] {
  return new RunLogAdapter(io).recent(RepositoryRoot.of(root));
}

export function registeredNames(io: Io, _root: string): string[] {
  try {
    return SensorRegistrations.of(manifestPorts(io).registrations)
      .inEffect()
      .map(({ name }) => name);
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
