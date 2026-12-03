import { InstalledSensors } from "../../../domain/plugins/installed-sensors.value-object.js";
import { SensorCommand } from "../../../domain/plugins/sensor-command.value-object.js";
import type { SensorCatalog } from "../../../domain/sensing/sensor-catalog.port.js";
import {
  type RegisteredSensor,
  SensorChoice,
} from "../../../domain/sensing/sensor-choice.specification.js";
import type {
  SensorSelection,
  SensorSelectionInput,
} from "../../../domain/sensing/sensor-plan.value-object.js";
import type { SensorProgram } from "../../../domain/sensing/sensors.port.js";

export class SensorSelectionService {
  constructor(
    private readonly catalog: Pick<
      SensorCatalog,
      "sensorsInEffect" | "readRegistered"
    >,
  ) {}

  select(input: SensorSelectionInput): SensorSelection {
    const { sense, config, limits } = input;
    const registered: RegisteredSensor[] = this.catalog
      .sensorsInEffect()
      .map((one) => ({
        name: one.name,
        program: one.command,
        settings: config?.sensorSettings(one.name) ?? {},
        manifest: one.manifest,
      }));

    if (sense === null) {
      return { selected: [], installed: new InstalledSensors().read };
    }

    const requested: "all" | string[] =
      sense === "all" ? "all" : sense.map((one) => one.name);
    const choice = new SensorChoice(
      registered.map((one) => one.name),
      requested,
    );
    const first = choice.chosen(registered, new InstalledSensors(), undefined);
    const read = this.catalog.readRegistered(
      [
        ...first,
        ...registered
          .filter((one) => !first.some((chosen) => chosen.name === one.name))
          .map((one) => this.unsuited(one)),
      ],
      limits,
    );
    const selected = choice.chosen(
      registered,
      new InstalledSensors(new InstalledSensors().withRegistered(read)),
      config?.suites(),
    );
    const installed = new InstalledSensors().withRegistered({
      entries: Object.fromEntries(
        selected.flatMap((one, at) => {
          const entry =
            read.entries[new SensorCommand((first[at] ?? one).command).key()];

          return entry === undefined
            ? []
            : [[new SensorCommand(one.command).key(), entry]];
        }),
      ),
      unreadable: read.unreadable,
    });

    return { selected, installed };
  }

  private unsuited(one: RegisteredSensor): SensorProgram {
    return {
      name: one.name,
      command: SensorCommand.running(one.program, one.settings).list(),
      ...(one.manifest === undefined ? {} : { manifest: one.manifest }),
    };
  }
}
