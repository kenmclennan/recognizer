import type { FindingsRepository } from "../../domain/findings-repository.js";

const PLUGIN_NAME = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;

export function clearSensorResults(
  findings: Pick<FindingsRepository, "remove">,
  root: string,
  plugin: string,
): void {
  if (!PLUGIN_NAME.test(plugin)) {
    throw new Error(`${plugin} is not a plugin name`);
  }

  findings.remove(root, plugin);
}
