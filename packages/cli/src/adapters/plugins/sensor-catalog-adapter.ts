import {
  type InstalledRead,
  InstalledSensorsService,
  ManifestReaderService,
  type PluginLimits,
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
    return new InstalledSensorsService(manifestPorts(this.io)).read(
      names,
      limits === undefined
        ? undefined
        : (limits as unknown as Limits).readCommandOf,
    );
  }

  readRegistered(
    sensors: readonly RegisteredSensorInput[],
    limits?: PluginLimits,
  ): RegisteredRead {
    return new RegisteredSensors(sensors).read(
      limits === undefined
        ? (words) =>
            new ManifestReaderService(manifestPorts(this.io)).readCommand(words)
        : (limits as unknown as Limits).readCommandOf,
    );
  }
}
