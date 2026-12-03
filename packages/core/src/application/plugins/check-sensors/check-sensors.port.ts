import type {
  CheckableSensor,
  CheckOptions,
  SensorReport,
} from "../../../domain/plugins/sensor-check.value-object.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";

export interface CheckSensors {
  check(
    root: RepositoryRoot,
    sensors: readonly CheckableSensor[],
    options: CheckOptions,
  ): SensorReport[];
}
