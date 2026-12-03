import type { MissedModules } from "../../../domain/missed-modules.js";
import type { SensorRow } from "../../../domain/run/scan-plan.value-object.js";
import type { SensorGapsFound } from "../../../domain/sensing/sensor-gaps.value-object.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";

export interface FindMissedModules {
  find(
    root: RepositoryRoot,
    rows: readonly SensorRow[],
    found: SensorGapsFound,
  ): MissedModules[];
}
