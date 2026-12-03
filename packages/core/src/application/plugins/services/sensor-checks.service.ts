import type { ManifestCommandReader } from "../../../domain/plugins/installed-sensors.value-object.js";
import type { PluginPorts } from "../../../domain/plugins/plugin-ports.port.js";
import { Sensor } from "../../../domain/plugins/sensor.entity.js";
import type {
  CheckableSensor,
  CheckOptions,
  SensorReport,
} from "../../../domain/plugins/sensor-check.value-object.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import { ManifestReaderService } from "../../services/manifest-reader.service.js";

export type SensorChecksPorts = Pick<
  PluginPorts,
  "programs" | "commands" | "validators"
>;

export class SensorChecksService {
  constructor(private readonly ports: SensorChecksPorts) {}

  checkInstalled(
    root: RepositoryRoot,
    sensors: readonly CheckableSensor[],
    options: CheckOptions,
  ): SensorReport[] {
    return this.check(root, sensors, options, (words) =>
      new ManifestReaderService(this.ports).readCommand(words),
    );
  }

  check(
    root: RepositoryRoot,
    sensors: readonly CheckableSensor[],
    options: CheckOptions,
    read: ManifestCommandReader,
  ): SensorReport[] {
    return sensors.map((fields) =>
      new Sensor(fields).report(
        root,
        options,
        read,
        (words, runOptions) => this.ports.commands.check(words, runOptions),
        (text) => this.ports.validators.parse(text),
      ),
    );
  }
}
