import type {
  SensorSelection,
  SensorSelectionInput,
} from "../../../domain/sensing/sensor-plan.value-object.js";
import type { SensorSelectionService } from "../services/sensor-selection.service.js";
import type { SelectSensors } from "./select-sensors.port.js";

export class SelectSensorsUseCase implements SelectSensors {
  constructor(private readonly selection: SensorSelectionService) {}

  select(input: SensorSelectionInput): SensorSelection {
    return this.selection.select(input);
  }
}
