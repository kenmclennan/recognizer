import type { ManifestCommandReader } from "../../../domain/plugins/installed-sensors.value-object.js";
import type { PluginPorts } from "../../../domain/plugins/plugin-ports.port.js";
import {
  CHECK_TIMEOUT_MS,
  type CheckableSensor,
  type CheckOptions,
  SensorAnswer,
  SensorCheck,
  type SensorReport,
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
    return sensors.map((sensor) => this.checkOne(root, sensor, options, read));
  }

  private checkOne(
    root: RepositoryRoot,
    sensor: CheckableSensor,
    options: CheckOptions,
    read: ManifestCommandReader,
  ): SensorReport {
    const run = options.run === true;
    const check = new SensorCheck(sensor);

    if (!check.checkable()) {
      return check.unchecked();
    }

    const declared = read(
      (sensor.manifest ?? []).map((item) =>
        item.split("{repository}").join(root.value),
      ),
    );

    if (declared.ok && !declared.manifest.check) {
      return check.undemanded();
    }

    const [program, ...rest] = check.command.checkArguments(
      root,
      run,
      options,
    ) as [string, ...string[]];
    const result = this.ports.programs.run(program, rest, {
      cwd: root.value,
      ...(run ? {} : { timeoutMs: CHECK_TIMEOUT_MS }),
    });

    if (!result.started) {
      return check.notInstalled();
    }

    if (result.timedOut === true) {
      return check.unanswered("it timed out");
    }

    if (result.status !== 0) {
      return check.unanswered(
        check.failure(result.stderr, `exit status ${result.status}`),
      );
    }

    const answer = SensorAnswer.read(result.stdout, (text) =>
      this.ports.validators.parse(text),
    );

    if (answer === null) {
      return check.unanswered(
        check.failure(result.stderr, "it printed no readable gaps"),
      );
    }

    return check.answered(answer);
  }
}
