import type { FindingsRepository } from "../../../domain/analysis/findings.repository.js";
import type { Repository } from "../../../domain/repository.js";
import type { SensorCatalog } from "../../../domain/sensing/sensor-catalog.port.js";
import type { SensorFindingsFiles } from "../../../domain/sensing/sensor-findings-files.port.js";
import type { SensorResults } from "../../../domain/sensing/sensor-results.value-object.js";
import { SensorResultsTally } from "../../../domain/sensing/sensor-results-tally.domain-service.js";
import { PluginName } from "../../../domain/shared/plugin-name.value-object.js";
import type { Say } from "../../../domain/shared/process.port.js";
import { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type { ReadSensorResults } from "./read-sensor-results.port.js";

export interface ReadSensorResultsPorts {
  catalog: Pick<SensorCatalog, "sensorsInEffect">;
  findings: Pick<FindingsRepository, "readOverlays">;
  files: SensorFindingsFiles;
}

export class ReadSensorResultsUseCase implements ReadSensorResults {
  constructor(private readonly ports: ReadSensorResultsPorts) {}

  read(say: Say, root: string, repository: Repository): SensorResults {
    const { catalog, findings, files } = this.ports;
    const tally = new SensorResultsTally();
    const registered = catalog.sensorsInEffect().map(({ name }) => name);
    const at = RepositoryRoot.of(root);
    const gathered = files.gather(say, at, repository, registered);
    const hiddenKeys = new Set(
      gathered.flatMap((outcome) =>
        outcome.status === "read"
          ? outcome.hidden
              .filter((record) => record.severity === "violation")
              .flatMap((record) =>
                files.violationKeys(PluginName.parse(outcome.name), record),
              )
          : [],
      ),
    );
    const overlays = findings.readOverlays(at);
    const { results, notices } = tally.tally({
      registered,
      gathered,
      hiddenKeys,
      overlays,
      repository,
      tests: tally.needsTests(overlays)
        ? files.testsHash(at, repository)
        : null,
    });

    for (const notice of notices) {
      say("stderr", notice);
    }

    return results;
  }
}
