import type { RunSensorsInput } from "../../../domain/sensing/sensors.port.js";

export interface RunSensors {
  run(input: RunSensorsInput): Promise<void>;
}
