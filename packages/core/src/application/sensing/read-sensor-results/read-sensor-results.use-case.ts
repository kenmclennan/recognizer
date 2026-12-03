import type { Repository } from "../../../domain/repository.js";
import type { SensorCatalog } from "../../../domain/sensing/sensor-catalog.port.js";
import type { SensorFindingsFiles } from "../../../domain/sensing/sensor-findings-files.port.js";
import type { SensorResults } from "../../../domain/sensing/sensor-results-tally.domain-service.js";
import { SensorResultsTally } from "../../../domain/sensing/sensor-results-tally.domain-service.js";
import type { Say } from "../../../domain/shared/process.port.js";
import { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type { ReadSensorResults } from "./read-sensor-results.port.js";

export interface ReadSensorResultsPorts {
  catalog: Pick<SensorCatalog, "sensorsInEffect">;
  files: SensorFindingsFiles;
}

export class ReadSensorResultsUseCase implements ReadSensorResults {
  constructor(private readonly ports: ReadSensorResultsPorts) {}

  read(say: Say, root: string, repository: Repository): SensorResults {
    const registered = this.ports.catalog
      .sensorsInEffect()
      .map(({ name }) => name);
    const stored = this.ports.files.gather(
      say,
      RepositoryRoot.of(root),
      repository,
      registered,
    );
    const { results, notices } = new SensorResultsTally().tally({
      ...stored,
      registered,
      repository,
    });

    for (const notice of notices) {
      say("stderr", notice);
    }

    return results;
  }
}
