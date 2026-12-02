import type { ManifestCommandReader } from "../../../domain/plugins/installed-sensors.value-object.js";
import type {
  CheckableSensor,
  CheckOptions,
  SensorReport,
} from "../../../domain/plugins/sensor-check.value-object.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import {
  type SensorChecksPorts,
  SensorChecksService,
} from "../services/sensor-checks.service.js";
import type { CheckSensors } from "./check-sensors.port.js";

export type CheckSensorsPorts = SensorChecksPorts;

export class CheckSensorsUseCase implements CheckSensors {
  constructor(private readonly ports: CheckSensorsPorts) {}

  check(
    root: RepositoryRoot,
    sensors: readonly CheckableSensor[],
    options: CheckOptions,
    read?: ManifestCommandReader,
  ): SensorReport[] {
    return new SensorChecksService(this.ports).check(
      root,
      sensors,
      options,
      read,
    );
  }
}
