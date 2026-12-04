import { InvalidEntity } from "../invalid-entity.js";
import { PluginProgram } from "../plugins/plugin-program.value-object.js";
import type { JsonText } from "./json-text.port.js";
import { SensorConfigEntry } from "./sensor-config-entry.value-object.js";

export interface SensorRegistration {
  readonly command: readonly string[];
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
  readonly env?: Readonly<Record<string, string>>;
  readonly runner?: string;
  [key: string]: unknown;
}

export interface ConfigSections {
  readonly scanners?: Readonly<Record<string, string>>;
  readonly sensors?: Readonly<Record<string, SensorEntry>>;
  readonly tests?: readonly TestSuite[];
}

export class Config {
  private constructor(private readonly sections: ConfigSections) {}

  static of(sections: ConfigSections): Config {
    return new Config(sections);
  }

  static empty(): Config {
    return new Config({});
  }

  scanners(): Readonly<Record<string, string>> | undefined {
    return this.sections.scanners;
  }

  sensors(): Readonly<Record<string, SensorEntry>> | undefined {
    return this.sections.sensors;
  }

  suites(): readonly TestSuite[] | undefined {
    return this.sections.tests;
  }

  sensorSettings(name: string, json: JsonText): Record<string, unknown> {
    return SensorSettings.of(this.sections, name).values(json);
  }
}

export class SensorSettings {
  private constructor(
    private readonly entry: unknown,
    private readonly program: string,
  ) {}

  static of(
    config: { readonly sensors?: Readonly<Record<string, unknown>> } | null,
    name: string,
  ): SensorSettings {
    return new SensorSettings(
      config?.sensors?.[name],
      new PluginProgram("sensor", name).text(),
    );
  }

  values(json: JsonText): Record<string, unknown> {
    const entry = new SensorConfigEntry(this.entry);
    const mapping = entry.mapping();

    if (mapping !== null) {
      return mapping;
    }

    const command = entry.command();

    return command !== null && command[0] === this.program
      ? this.settingsInCommand(command, json)
      : {};
  }

  private settingsInCommand(
    command: unknown[],
    json: JsonText,
  ): Record<string, unknown> {
    const at = command.indexOf("--settings");
    const text = at === -1 ? undefined : command[at + 1];

    if (typeof text !== "string") {
      return {};
    }

    let parsed: unknown;

    try {
      parsed = json.parse(text);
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
