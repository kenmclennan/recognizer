import type {
  InstalledRead,
  RegisteredRead,
  RegisteredSensorInput,
  SensorInEffect,
} from "../../../domain/plugins/installed-sensors.value-object.js";
import type { PluginLimits } from "../../../domain/shared/process.port.js";

export interface SensorCatalog {
  installedNames(): string[];
  sensorsInEffect(): SensorInEffect[];
  unreadableFolders(): string[];
  readInstalled(
    names?: readonly string[],
    limits?: PluginLimits,
  ): InstalledRead;
  readRegistered(
    sensors: readonly RegisteredSensorInput[],
    limits?: PluginLimits,
  ): RegisteredRead;
}
