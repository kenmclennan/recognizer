import type { SensorRow } from "../../../domain/run/scan-plan.value-object.js";
import type { SensorProgram } from "../../../domain/sensing/sensors.port.js";
import type { PluginLimits } from "../../../domain/shared/process.port.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";

export interface SensorGaps {
  readonly gaps: Record<string, string[]>;
  readonly never: string[];
}

export interface FindSensorGaps {
  find(
    root: RepositoryRoot,
    rows: readonly SensorRow[],
    modules: readonly string[],
    edited?: readonly string[],
    added?: readonly string[],
  ): SensorGaps;
}
