import type { PluginPorts } from "../../../domain/plugins/plugin-ports.port.js";
import { Sensor } from "../../../domain/plugins/sensor.entity.js";
import type { CheckableSensor } from "../../../domain/plugins/sensor-check.value-object.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type { GuideSensor, SensorGuide } from "./guide-sensor.port.js";

export class GuideSensorUseCase implements GuideSensor {
  constructor(private readonly ports: Pick<PluginPorts, "programs">) {}

  guide(root: RepositoryRoot, fields: CheckableSensor): SensorGuide {
    const sensor = new Sensor(fields);

    if (!sensor.checkable()) {
      return { text: "" };
    }

    const [program, ...rest] = sensor.guideArguments() as [string, ...string[]];
    const result = this.ports.programs.run(program, rest, { cwd: root.value });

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
