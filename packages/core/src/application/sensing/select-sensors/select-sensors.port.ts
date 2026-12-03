import type {
  SensorSelection,
  SensorSelectionInput,
} from "../../../domain/sensing/sensor-plan.value-object.js";

export interface SelectSensors {
  select(input: SensorSelectionInput): SensorSelection;
}
