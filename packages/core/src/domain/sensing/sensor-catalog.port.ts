import type {
  InstalledRead,
  RegisteredRead,
  RegisteredSensorInput,
  SensorInEffect,
} from "../plugins/installed-sensors.value-object.js";
import type { PluginLimits } from "../shared/process.port.js";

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
