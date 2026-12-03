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

export type SensorChecksPorts = Pick<PluginPorts, "programs" | "validators">;

export class SensorChecksService {
  constructor(private readonly ports: SensorChecksPorts) {}

  check(
    root: RepositoryRoot,
    sensors: readonly CheckableSensor[],
    options: CheckOptions,
    read: ManifestCommandReader = (words) =>
      new ManifestReaderService(this.ports).readCommand(words),
  ): SensorReport[] {
    return sensors.map((fields) =>
      this.checkOne(root, new Sensor(fields), options, read),
    );
  }

  private checkOne(
    root: RepositoryRoot,
    sensor: Sensor,
    options: CheckOptions,
    read: ManifestCommandReader,
  ): SensorReport {
    if (!sensor.checkable()) {
      return sensor.unchecked();
    }

    const declared = read(sensor.manifestCommand(root));

    if (declared.ok && !declared.manifest.check) {
      return sensor.undemanded();
    }

    const [program, ...rest] = sensor.checkArguments(root, options) as [
      string,
      ...string[],
    ];
    const result = this.ports.programs.run(
      program,
      rest,
      sensor.checkRunOptions(root, options),
    );

    return sensor.checked(result, (text) => this.ports.validators.parse(text));
  }
}
