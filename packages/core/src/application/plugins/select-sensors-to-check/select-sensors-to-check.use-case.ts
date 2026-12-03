import { InvalidRequest } from "../../../domain/invalid-request.js";
import {
  InstalledSensors,
  RegisteredSensors,
  SensorRegistrations,
} from "../../../domain/plugins/installed-sensors.value-object.js";
import type { PluginPorts } from "../../../domain/plugins/plugin-ports.port.js";
import { RequestedSensors } from "../../../domain/plugins/requested-sensors.value-object.js";
import type { CheckableSensor } from "../../../domain/plugins/sensor-check.value-object.js";
import { SensorCommand } from "../../../domain/plugins/sensor-command.value-object.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import { ManifestReaderService } from "../../services/manifest-reader.service.js";
import type { SelectSensorsToCheck } from "./select-sensors-to-check.port.js";

export type SensorsToCheckPorts = Pick<
  PluginPorts,
  "programs" | "validators" | "repository" | "registrations"
>;

export class SelectSensorsToCheckUseCase implements SelectSensorsToCheck {
  constructor(private readonly ports: SensorsToCheckPorts) {}

  select(
    root: RepositoryRoot,
    name: string | undefined,
    withSuites = true,
  ): CheckableSensor[] {
    const registered = SensorRegistrations.of(this.ports.registrations)
      .inEffect()
      .map((one) => ({
        name: one.name,
        command: SensorCommand.running(
          one.command,
          this.ports.repository.sensorSettings(root, one.name),
        ).list(),
        manifest: one.manifest,
      }));
    const chosen = new RequestedSensors(
      name === undefined ? "all" : [name],
    ).from(registered);

    if (!withSuites) {
      return chosen;
    }

    const reader = new ManifestReaderService(this.ports);
    const installed = new InstalledSensors(
      new InstalledSensors().withRegistered(
        new RegisteredSensors(chosen).read((words) =>
          reader.readCommand(words),
        ),
      ),
    );
    const read = this.ports.repository.suites(root);

    if (read.kind === "unreadable") {
      throw new InvalidRequest([read.message]);
    }

    const suites = read.suites;

    return chosen.map((one) => ({
      ...one,
      command: installed.withSuiteSettings(one.command, suites, (text) =>
        this.ports.validators.parse(text),
      ),
    }));
  }
}
