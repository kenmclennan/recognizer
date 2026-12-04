import type { ConfigDocument } from "../configuration/config-document.value-object.js";
import type { InstalledRead } from "../plugins/installed-sensors.value-object.js";
import {
  InstalledSensors,
  type RegisteredRead,
  type SensorInEffect,
} from "../plugins/installed-sensors.value-object.js";
import { SensorCommand } from "../plugins/sensor-command.value-object.js";
import type { PluginLimits } from "../shared/process.port.js";
import type { RepositoryRoot } from "../shared/repository-root.value-object.js";
import {
  type RegisteredSensor,
  SensorChoice,
} from "./sensor-choice.specification.js";
import type { SensorProgram } from "./sensors.port.js";

export interface SensorSelection {
  readonly selected: readonly SensorProgram[];
  readonly installed: InstalledRead;
}

export interface SensorRequest {
  readonly name: string;
  readonly suites?: readonly string[];
}

export class SensorSelector {
  registered(
    inEffect: readonly SensorInEffect[],
    config: ConfigDocument | null,
  ): RegisteredSensor[] {
    return inEffect.map((one) => ({
      name: one.name,
      program: one.command,
      settings: config?.sensorSettings(one.name) ?? {},
      manifest: one.manifest,
    }));
  }

  none(): SensorSelection {
    return { selected: [], installed: new InstalledSensors().read };
  }

  toRead(
    registered: readonly RegisteredSensor[],
    sense: "all" | readonly SensorRequest[],
  ): SensorProgram[] {
    const first = this.first(registered, sense);

    return [
      ...first,
      ...registered
        .filter((one) => !first.some((chosen) => chosen.name === one.name))
        .map((one) => this.unsuited(one)),
    ];
  }

  selection(
    registered: readonly RegisteredSensor[],
    sense: "all" | readonly SensorRequest[],
    read: RegisteredRead,
    config: ConfigDocument | null,
  ): SensorSelection {
    const first = this.first(registered, sense);
    const selected = this.choice(registered, sense).chosen(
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

  private first(
    registered: readonly RegisteredSensor[],
    sense: "all" | readonly SensorRequest[],
  ): SensorProgram[] {
    return this.choice(registered, sense).chosen(
      registered,
      new InstalledSensors(),
      undefined,
    );
  }

  private choice(
    registered: readonly RegisteredSensor[],
    sense: "all" | readonly SensorRequest[],
  ): SensorChoice {
    return new SensorChoice(
      registered.map((one) => one.name),
      sense === "all" ? "all" : sense.map((one) => one.name),
    );
  }

  private unsuited(one: RegisteredSensor): SensorProgram {
    return {
      name: one.name,
      command: SensorCommand.running(one.program, one.settings).list(),
      ...(one.manifest === undefined ? {} : { manifest: one.manifest }),
    };
  }
}
