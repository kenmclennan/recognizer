import type { Repository } from "../../../domain/repository.js";
import type { SensorResults } from "../../../domain/sensing/sensor-results.value-object.js";
import type { Say } from "../../../domain/shared/process.port.js";
import type { SensorResultsService } from "../services/sensor-results.service.js";
import type { ReadSensorResults } from "./read-sensor-results.port.js";

export class ReadSensorResultsUseCase implements ReadSensorResults {
  constructor(private readonly results: SensorResultsService) {}

  read(say: Say, root: string, repository: Repository): SensorResults {
    return this.results.read(say, root, repository);
  }
}
