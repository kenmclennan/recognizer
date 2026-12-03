import type { PluginLimits } from "../shared/process.port.js";
import type { RepositoryRoot } from "../shared/repository-root.value-object.js";
import type { SensorProgram } from "./sensors.port.js";

export interface CommitGapsInput {
  readonly commit: string | null;
  readonly sensors: readonly { name: string; command: string[] }[];
}

export interface ProgramGapsInput {
  readonly sensors: readonly SensorProgram[];
  readonly install: Record<string, string>;
}

export interface ReadinessInput {
  readonly root: RepositoryRoot;
  readonly commit: string | null;
  readonly sensors: readonly SensorProgram[];
  readonly limits: PluginLimits;
}

export interface SensorGaps {
  readonly gaps: Record<string, string[]>;
  readonly never: string[];
}

export interface SensorGapsFound {
  readonly scope: string[];
  readonly gaps: Record<string, string[]>;
  readonly never: string[];
  readonly changed: string[];
}
