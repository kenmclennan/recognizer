import type { FindingsRepository } from "../../domain/findings-repository.js";
import { PluginName } from "../../domain/shared/plugin-name.value-object.js";

export function clearSensorResults(
  findings: Pick<FindingsRepository, "remove">,
  root: string,
  plugin: string,
): void {
  if (!PluginName.isValid(plugin)) {
    throw new Error(`${plugin} is not a plugin name`);
  }

  findings.remove(root, plugin);
}
