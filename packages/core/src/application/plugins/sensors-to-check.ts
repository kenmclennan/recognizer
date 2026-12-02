import type { CheckableSensor } from "../../domain/plugins/sensor-check.js";
import { SensorRunCommand } from "../../domain/plugins/sensor-run-command.value-object.js";
import {
  readRegisteredSensors,
  sensorsInEffect,
  withRegistered,
} from "./installed-sensors.js";
import type { PluginPorts } from "./internal/plugin-ports.js";
import { readManifestCommand } from "./read-manifest.js";
import { selectSensors } from "./select-sensors.js";

export type SensorsToCheckPorts = Pick<
  PluginPorts,
  "programs" | "validators" | "repository" | "registrations"
>;

export function sensorsToCheck(
  ports: SensorsToCheckPorts,
  root: string,
  name: string | undefined,
  withSuites = true,
): CheckableSensor[] {
  const registered = sensorsInEffect(ports).map((one) => ({
    name: one.name,
    command: SensorRunCommand.of(
      one.command,
      ports.repository.sensorSettings(root, one.name),
    ).words(),
    manifest: one.manifest,
  }));
  const requested = name === undefined ? "all" : [name];

  if (!withSuites) {
    return selectSensors(registered, requested);
  }

  const chosen = selectSensors(registered, requested);
  const read = withRegistered(
    { sensors: [], unreadable: [] },
    readRegisteredSensors(chosen, (words) => readManifestCommand(ports, words)),
  );

  return selectSensors(
    registered,
    requested,
    ports.repository.suites(root),
    read,
  );
}
