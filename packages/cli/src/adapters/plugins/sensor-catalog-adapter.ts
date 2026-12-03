import {
  type InstalledRead,
  type PluginLimits,
  RegisteredPluginSet,
  type RegisteredRead,
  type RegisteredSensorInput,
  RegisteredSensors,
  type SensorCatalog,
  type SensorInEffect,
  SensorRegistrations,
} from "@recognizer/core";
import type { Io } from "../../cli.js";
import { manifestPorts } from "../../manifest-ports.js";
import type { createPluginLimits } from "../../plugin-run.js";

type Limits = ReturnType<typeof createPluginLimits>;

export class SensorCatalogAdapter implements SensorCatalog {
  constructor(private readonly io: Io) {}

  installedNames(): string[] {
    return SensorRegistrations.of(manifestPorts(this.io).registrations).names();
  }

  sensorsInEffect(): SensorInEffect[] {
    return SensorRegistrations.of(
      manifestPorts(this.io).registrations,
    ).inEffect();
  }

  unreadableFolders(): string[] {
    return manifestPorts(this.io).programs.unreadableOnPath();
  }

  readInstalled(
    names?: readonly string[],
    limits?: PluginLimits,
  ): InstalledRead {
    const ports = manifestPorts(this.io);

    return new RegisteredPluginSet(
      ports.registrations.entries().plugins,
    ).installedSensors(
      limits === undefined
        ? (words) => ports.manifests.readCommand(words)
        : (limits as unknown as Limits).readCommandOf,
      names,
    );
  }

  readRegistered(
    sensors: readonly RegisteredSensorInput[],
    limits?: PluginLimits,
  ): RegisteredRead {
    return new RegisteredSensors(sensors).read(
      limits === undefined
        ? (words) => manifestPorts(this.io).manifests.readCommand(words)
        : (limits as unknown as Limits).readCommandOf,
    );
  }
}
