import type { SensorRow } from "../../../domain/run/scan-plan.value-object.js";
import type { SensorGaps } from "../../../domain/sensing/sensor-gaps.value-object.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";

export interface FindSensorGaps {
  find(
    root: RepositoryRoot,
    rows: readonly SensorRow[],
    modules: string[],
    edited?: readonly string[],
    added?: readonly string[],
  ): SensorGaps;
}
