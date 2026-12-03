import { InvalidRequest } from "../invalid-request.js";
import type { InstalledSensors } from "../plugins/installed-sensors.value-object.js";
import { SensorCommand } from "../plugins/sensor-command.value-object.js";
import type { SensorProgram } from "./sensors.port.js";

export interface RegisteredSensor {
  readonly name: string;
  readonly program: readonly string[];
  readonly settings: Readonly<Record<string, unknown>>;
  readonly manifest?: readonly string[];
}

export class SensorChoice {
  static readonly NO_SENSORS_REGISTERED =
    "no sensors are registered: register one with recognizer plugin register <program|path>";

  constructor(
    private readonly names: readonly string[],
    private readonly requested: "all" | readonly string[],
  ) {}

  refusal(): InvalidRequest | null {
    const { names, requested } = this;

    if (requested !== "all" && requested.includes("duplication")) {
      return new InvalidRequest([
        "duplication is not a sensor: the structure sensor checks it, set under sensors.structure.duplication",
      ]);
    }

    if (names.length === 0) {
      return new InvalidRequest([SensorChoice.NO_SENSORS_REGISTERED]);
    }

    if (requested === "all") {
      return null;
    }

    const unknown = requested.filter((name) => !names.includes(name));

    return unknown.length > 0
      ? new InvalidRequest([
          ...unknown.map((name) => `no such sensor: ${name}`),
          `registered sensors: ${names.join(", ")}`,
        ])
      : null;
  }

  chosen(
    registered: readonly RegisteredSensor[],
    installed: InstalledSensors,
    suites: readonly unknown[] | undefined,
  ): SensorProgram[] {
    const refusal = this.refusal();

    if (refusal !== null) {
      throw refusal;
    }

    const { requested } = this;

    return registered
      .filter((one) => requested === "all" || requested.includes(one.name))
      .map((one) => this.programOf(one, installed, suites));
  }

  private programOf(
    one: RegisteredSensor,
    installed: InstalledSensors,
    suites: readonly unknown[] | undefined,
  ): SensorProgram {
    const command = SensorCommand.running(one.program, one.settings);
    const withSuites =
      suites !== undefined &&
      installed.entryFor(command.words)?.runs_tests === true
        ? SensorCommand.running(one.program, { ...one.settings, tests: suites })
        : command;

    return {
      name: one.name,
      command: withSuites.list(),
      ...(one.manifest === undefined ? {} : { manifest: one.manifest }),
    };
  }
}
