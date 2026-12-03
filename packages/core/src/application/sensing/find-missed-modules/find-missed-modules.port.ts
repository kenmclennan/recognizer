import type { SensorRow } from "../../../domain/run/scan-plan.value-object.js";
import type { MissedModules } from "../../../domain/sensing/missed-modules-search.value-object.js";
import type { SensorProgram } from "../../../domain/sensing/sensors.port.js";
import type { PluginLimits } from "../../../domain/shared/process.port.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";

export interface SensorGapsFound {
  readonly scope: readonly string[];
  readonly gaps: Record<string, string[]>;
  readonly never: string[];
  readonly changed: readonly string[];
}

export interface FindMissedModules {
  find(
    root: RepositoryRoot,
    rows: readonly SensorRow[],
    found: SensorGapsFound,
  ): MissedModules[];
}
