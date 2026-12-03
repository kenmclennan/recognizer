import type { PluginPorts } from "../../../domain/plugins/plugin-ports.port.js";
import {
  type CheckableSensor,
  SensorCheck,
} from "../../../domain/plugins/sensor-check.value-object.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type { GuideSensor, SensorGuide } from "./guide-sensor.port.js";

export class GuideSensorUseCase implements GuideSensor {
  constructor(private readonly ports: Pick<PluginPorts, "programs">) {}

  guide(root: RepositoryRoot, sensor: CheckableSensor): SensorGuide {
    const check = new SensorCheck(sensor);

    if (!check.checkable()) {
      return { text: "" };
    }

    const prefix = check.command.splitAtRun()?.prefix ?? [];
    const result = this.ports.programs.run(
      prefix[0] as string,
      [...prefix.slice(1), "guide"],
      { cwd: root.value },
    );

    if (!result.started) {
      return { failure: check.command.notInstalled() };
    }

    if (result.status !== 0) {
      return {
        failure: check.failure(
          result.stderr,
          `${sensor.name} exited ${result.status}`,
        ),
      };
    }

    return { text: result.stdout };
  }
}
