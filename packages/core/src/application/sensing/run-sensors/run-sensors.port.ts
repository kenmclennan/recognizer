import type { RunSensorsInput } from "../../../domain/sensing/sensor-run.value-object.js";

export interface RunSensors {
  run(input: RunSensorsInput): Promise<void>;
}
