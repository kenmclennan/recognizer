import type { FindingsRepository } from "../../domain/findings-repository.js";
import { PluginName } from "../../domain/shared/plugin-name.value-object.js";

export class ClearSensorResultsService {
  constructor(private readonly findings: Pick<FindingsRepository, "remove">) {}

  clear(root: string, plugin: string): void {
    if (PluginName.parse(plugin) === null) {
      throw new Error(`${plugin} is not a plugin name`);
    }

    this.findings.remove(root, plugin);
  }
}
