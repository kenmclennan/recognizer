import type { RunSensorsInput } from "../../../domain/sensing/sensor-run.value-object.js";
import type { SensorRunService } from "../services/sensor-run.service.js";
import type { RunSensors } from "./run-sensors.port.js";

export class RunSensorsUseCase implements RunSensors {
  constructor(private readonly running: SensorRunService) {}

  run(input: RunSensorsInput): Promise<void> {
    return this.running.run(input);
  }
}
