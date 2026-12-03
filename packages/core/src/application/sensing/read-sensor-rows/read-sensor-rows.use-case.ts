import type { ConfigRepository } from "../../../domain/configuration/config.repository.js";
import type { SensorRow } from "../../../domain/run/scan-plan.value-object.js";
import type { SensorCatalog } from "../../../domain/sensing/sensor-catalog.port.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type { ReadSensorRows } from "./read-sensor-rows.port.js";

export class ReadSensorRowsUseCase implements ReadSensorRows {
  constructor(
    private readonly config: Pick<ConfigRepository, "sensorConfig">,
    private readonly catalog: Pick<SensorCatalog, "readInstalled">,
  ) {}

  read(root: RepositoryRoot): SensorRow[] {
    const config = this.config.sensorConfig(root);
    const suites = (config?.suites() ?? []).map(({ name, language }) => ({
      name,
      language,
    }));

    return this.catalog
      .readInstalled()
      .sensors.filter(({ listed }) => listed)
      .sort((a, b) => a.display.localeCompare(b.display))
      .map((one) => ({
        name: one.name,
        display: one.display,
        runsTests: one.runs_tests,
        scoped: one.scoped,
        registered: true,
        ...(one.runs_tests && suites.length > 0 ? { suites } : {}),
      }));
  }
}
