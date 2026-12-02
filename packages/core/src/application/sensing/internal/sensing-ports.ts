import type { ConfigRepository } from "../../../domain/configuration/config.repository.js";
import type { FindingsRepository } from "../../../domain/findings-repository.js";
import type { Clock } from "../../../domain/shared/clock.port.js";
import type { SelectionFiles } from "../ports/selection-files.js";
import type { SensorCatalog } from "../ports/sensor-catalog.js";
import type { Sensors } from "../ports/sensors.js";

export interface SensingPorts {
  sensors: Sensors;
  config: ConfigRepository;
  clock: Clock;
  catalog: SensorCatalog;
  files: SelectionFiles;
  findings: FindingsRepository;
}
