import type { FindingsRepository } from "../../../domain/analysis/findings.repository.js";
import { PluginName } from "../../../domain/shared/plugin-name.value-object.js";
import { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type { ClearSensorResults } from "./clear-sensor-results.port.js";

export class ClearSensorResultsUseCase implements ClearSensorResults {
  constructor(private readonly findings: Pick<FindingsRepository, "remove">) {}

  clear(root: string, plugin: string): void {
    if (PluginName.parse(plugin) === null) {
      throw new Error(`${plugin} is not a plugin name`);
    }

    this.findings.remove(RepositoryRoot.of(root), PluginName.of(plugin));
  }
}
