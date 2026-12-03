import type { SensorCatalog } from "../../../domain/sensing/sensor-catalog.port.js";
import type {
  SensorSelection,
  SensorSelectionInput,
} from "../../../domain/sensing/sensor-plan.value-object.js";
import { SensorSelector } from "../../../domain/sensing/sensor-selector.domain-service.js";
import type { SelectSensors } from "./select-sensors.port.js";

export class SelectSensorsUseCase implements SelectSensors {
  constructor(
    private readonly catalog: Pick<
      SensorCatalog,
      "sensorsInEffect" | "readRegistered"
    >,
  ) {}

  select(input: SensorSelectionInput): SensorSelection {
    const { sense, config, limits } = input;
    const selector = new SensorSelector();
    const registered = selector.registered(
      this.catalog.sensorsInEffect(),
      config,
    );

    if (sense === null) {
      return selector.none();
    }

    const read = this.catalog.readRegistered(
      selector.toRead(registered, sense),
      limits,
    );

    return selector.selection(registered, sense, read, config);
  }
}
