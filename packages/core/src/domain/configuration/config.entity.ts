import { InvalidEntity } from "../invalid-entity.js";
import { PluginProgram } from "../plugins/plugin-program.value-object.js";
import type { JsonText } from "./json-text.port.js";
import { SensorConfigEntry } from "./sensor-config-entry.value-object.js";

export interface SensorRegistration {
  readonly command: string[];
}

export type SensorEntry =
  | SensorRegistration
  | Readonly<Record<string, unknown>>
  | "off";

export interface TestSuite {
  readonly name: string;
  readonly language: string;
  readonly directory: string;
  readonly command: string;
  readonly activate?: string;
  readonly env?: Record<string, string>;
  readonly runner?: string;
  [key: string]: unknown;
}

export interface Config {
  readonly scanners?: Record<string, string>;
  readonly sensors?: Record<string, SensorEntry>;
  readonly tests?: TestSuite[];
}

export class SensorSettings {
  private constructor(
    private readonly entry: unknown,
    private readonly program: string,
    private readonly json: JsonText,
  ) {}

  static of(
    config: { sensors?: Record<string, unknown> } | null,
    name: string,
    json: JsonText,
  ): SensorSettings {
    return new SensorSettings(
      config?.sensors?.[name],
      new PluginProgram("sensor", name).text(),
      json,
    );
  }

  values(): Record<string, unknown> {
    const entry = new SensorConfigEntry(this.entry);
    const mapping = entry.mapping();

    if (mapping !== null) {
      return mapping;
    }

    const command = entry.command();

    return command !== null && command[0] === this.program
      ? this.settingsInCommand(command)
      : {};
  }

  private settingsInCommand(command: unknown[]): Record<string, unknown> {
    const at = command.indexOf("--settings");
    const text = at === -1 ? undefined : command[at + 1];

    if (typeof text !== "string") {
      return {};
    }

    let parsed: unknown;

    try {
      parsed = this.json.parse(text);
    } catch {
      throw new InvalidEntity(
        "sensor settings",
        `the --settings value in the ${this.program} command is not JSON`,
        text,
      );
    }

    return SensorSettings.isPlainObject(parsed) ? parsed : {};
  }

  private static isPlainObject(
    value: unknown,
  ): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
  }
}
