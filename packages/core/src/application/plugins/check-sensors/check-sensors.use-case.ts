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
  private readonly checks: SensorChecksService;

  constructor(ports: CheckSensorsPorts) {
    this.checks = new SensorChecksService(ports);
  }

  check(
    root: RepositoryRoot,
    sensors: readonly CheckableSensor[],
    options: CheckOptions,
  ): SensorReport[] {
    return this.checks.checkInstalled(root, sensors, options);
  }
}
