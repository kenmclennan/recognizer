import type { SensorRow } from "../../../domain/scan-plan.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";

export interface ReadSensorRows {
  read(root: RepositoryRoot): SensorRow[];
}
