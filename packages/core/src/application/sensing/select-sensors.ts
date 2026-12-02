import {
  type InstalledRead,
  InstalledSensors,
} from "../../domain/plugins/installed-sensors.value-object.js";
import { RequestedSensors } from "../../domain/plugins/requested-sensors.value-object.js";
import { SensorCommand } from "../../domain/plugins/sensor-command.value-object.js";
import type { SensingPorts } from "./internal/sensing-ports.js";
import type { SensorSelection, SensorSelectionInput } from "./ports/sensors.js";

export type { SensorSelection, SensorSelectionInput };

export function selectSensors(
  ports: SensingPorts,
  input: SensorSelectionInput,
): SensorSelection {
  const { sense, config, limits } = input;
  const inEffect = ports.catalog.sensorsInEffect();
  const settings = new Map(
    inEffect.map((one) => [one.name, config?.sensorSettings(one.name) ?? {}]),
  );
  const programs = new Map(inEffect.map((one) => [one.name, one.command]));
  const registered = inEffect.map((one) => ({
    name: one.name,
    command: SensorCommand.running(
      one.command,
      settings.get(one.name) ?? {},
    ).list(),
    manifest: one.manifest,
  }));
  const requested: "all" | string[] =
    sense === "all" || sense === null ? "all" : sense.map((one) => one.name);
  let installed: InstalledRead = { sensors: [], unreadable: [] };
  let selected: { name: string; command: string[]; manifest?: string[] }[] = [];

  if (sense !== null) {
    const first = new RequestedSensors(requested).from(registered);
    const read = ports.catalog.readRegistered(
      [
        ...first,
        ...registered.filter(
          (one) => !first.some((chosen) => chosen.name === one.name),
        ),
      ],
      limits,
    );
    const known = new InstalledSensors(
      new InstalledSensors(installed).withRegistered(read),
    );
    const suites = config?.suites();

    selected = first.map((one) => ({
      ...one,
      command:
        suites === undefined || !known.runsTests(one.command)
          ? one.command
          : SensorCommand.running(programs.get(one.name) ?? [], {
              ...settings.get(one.name),
              tests: suites,
            }).list(),
    }));
    installed = new InstalledSensors(installed).withRegistered({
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
  }

  return { selected, installed };
}
