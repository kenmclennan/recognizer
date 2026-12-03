import type { PluginPorts } from "../../../domain/plugins/plugin-ports.port.js";
import { Sensor } from "../../../domain/plugins/sensor.entity.js";
import type {
  CheckableSensor,
  CheckOptions,
  SensorReport,
} from "../../../domain/plugins/sensor-check.value-object.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type { CheckSensors } from "./check-sensors.port.js";

export type CheckSensorsPorts = Pick<
  PluginPorts,
  "commands" | "manifests" | "validators"
>;

export class CheckSensorsUseCase implements CheckSensors {
  constructor(private readonly ports: CheckSensorsPorts) {}

  check(
    root: RepositoryRoot,
    sensors: readonly CheckableSensor[],
    options: CheckOptions,
  ): SensorReport[] {
    return sensors.map((fields) =>
      new Sensor(fields).report(
        root,
        options,
        (words) => this.ports.manifests.readCommand(words),
        (words, runOptions) => this.ports.commands.check(words, runOptions),
        (text) => this.ports.validators.parse(text),
      ),
    );
  }
}
