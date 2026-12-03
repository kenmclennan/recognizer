import {
  type InstalledRead,
  type ManifestCommandReader,
  SensorRegistrations,
} from "../../domain/plugins/installed-sensors.value-object.js";
import { Plugin } from "../../domain/plugins/plugin.entity.js";
import { PluginOrder } from "../../domain/plugins/plugin-order.value-object.js";
import { PluginProgram } from "../../domain/plugins/plugin-program.value-object.js";
import type { PluginRegistrations } from "../../domain/plugins/plugin-registrations.port.js";
import {
  type ManifestReaderPorts,
  ManifestReaderService,
} from "./manifest-reader.service.js";

export interface InstalledSensorsPorts extends ManifestReaderPorts {
  readonly registrations?: PluginRegistrations;
}

export class InstalledSensorsService {
  constructor(private readonly ports: InstalledSensorsPorts) {}

  read(
    names?: readonly string[],
    readCommand: ManifestCommandReader = (words) =>
      new ManifestReaderService(this.ports).readCommand(words),
  ): InstalledRead {
    const registrations = SensorRegistrations.of(this.ports.registrations);
    const present = registrations.names();
    const wanted = names ?? present;
    const result: InstalledRead = { sensors: [], unreadable: [] };

    for (const name of present.filter((one) => wanted.includes(one))) {
      const manifest = readCommand(registrations.manifestOf(name));

      if (manifest.ok && manifest.manifest.kind === "sensor") {
        result.sensors.push(new Plugin(manifest.manifest).sensorEntry());
      } else {
        result.unreadable.push({
          name,
          reason: manifest.ok
            ? `${new PluginProgram("sensor", name).text()} manifest is not a sensor`
            : manifest.reason,
        });
      }
    }

    return {
      sensors: new PluginOrder(result.sensors).sorted(),
      unreadable: result.unreadable,
    };
  }
}
