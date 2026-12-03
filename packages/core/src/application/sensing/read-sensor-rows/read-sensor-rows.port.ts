import type { SensorRow } from "../../../domain/run/scan-plan.value-object.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";

export interface ReadSensorRows {
  read(root: RepositoryRoot): SensorRow[];
}
