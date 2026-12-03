import type { SensorSelection } from "../../../domain/sensing/sensor-selector.domain-service.js";
import type { SensorSelectionInput } from "../../../domain/sensing/sensors.port.js";

export interface SelectSensors {
  select(input: SensorSelectionInput): SensorSelection;
}
