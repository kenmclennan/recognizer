import type { PluginPorts } from "../../../domain/plugins/plugin-ports.port.js";
import { Sensor } from "../../../domain/plugins/sensor.entity.js";
import type { CheckableSensor } from "../../../domain/plugins/sensor-check.value-object.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type { GuideSensor, SensorGuide } from "./guide-sensor.port.js";

export class GuideSensorUseCase implements GuideSensor {
  constructor(private readonly ports: Pick<PluginPorts, "commands">) {}

  guide(root: RepositoryRoot, fields: CheckableSensor): SensorGuide {
    const sensor = new Sensor(fields);

    if (!sensor.checkable()) {
      return { text: "" };
    }

    const result = this.ports.commands.guide(
      sensor.guideArguments(),
      root.value,
    );

    if (!result.started) {
      return { failure: sensor.command.notInstalled() };
    }

    if (result.status !== 0) {
      return {
        failure: sensor.failure(
          result.stderr,
          `${sensor.name} exited ${result.status}`,
        ),
      };
    }

    return { text: result.stdout };
  }
}
