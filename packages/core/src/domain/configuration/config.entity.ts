import { PluginProgram } from "../plugins/plugin-program.value-object.js";
import type { JsonText } from "./json-text.port.js";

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
    if (!SensorSettings.isPlainObject(this.entry)) {
      return {};
    }

    if (Array.isArray(this.entry.command)) {
      return this.entry.command[0] === this.program
        ? this.settingsInCommand(this.entry.command)
        : {};
    }

    return this.entry;
  }

  private settingsInCommand(command: unknown[]): Record<string, unknown> {
    const at = command.indexOf("--settings");
    const text = at === -1 ? undefined : command[at + 1];

    if (typeof text !== "string") {
      return {};
    }

    try {
      const parsed: unknown = this.json.parse(text);

      return SensorSettings.isPlainObject(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }

  private static isPlainObject(
    value: unknown,
  ): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
  }
}
