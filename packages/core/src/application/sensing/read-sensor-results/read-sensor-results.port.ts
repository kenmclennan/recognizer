import type { Repository } from "../../../domain/repository.js";
import type { SensorResults } from "../../../domain/sensing/sensor-results-tally.domain-service.js";
import type { Say } from "../../../domain/shared/process.port.js";

export interface ReadSensorResults {
  read(say: Say, root: string, repository: Repository): SensorResults;
}
