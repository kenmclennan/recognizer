import { sensorProgramName } from "../sensor-program.js";

export interface SensorRegistration {
  command: string[];
}

export type SensorEntry =
  | SensorRegistration
  | Readonly<Record<string, unknown>>
  | "off";

export interface TestSuite {
  name: string;
  language: string;
  directory: string;
  command: string;
  activate?: string;
  env?: Record<string, string>;
  runner?: string;
  [key: string]: unknown;
}

export interface Config {
  scanners?: Record<string, string>;
  sensors?: Record<string, SensorEntry>;
  tests?: TestSuite[];
}

function settingsInCommand(command: unknown[]): Record<string, unknown> {
  const at = command.indexOf("--settings");
  const text = at === -1 ? undefined : command[at + 1];

  if (typeof text !== "string") {
    return {};
  }

  try {
    const parsed: unknown = JSON.parse(text);

    return isPlainObject(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

export function sensorSettingsOf(
  config: { sensors?: Record<string, unknown> } | null,
  name: string,
): Record<string, unknown> {
  const entry = config?.sensors?.[name];

  if (!isPlainObject(entry)) {
    return {};
  }

  if (Array.isArray(entry.command)) {
    return entry.command[0] === sensorProgramName(name)
      ? settingsInCommand(entry.command)
      : {};
  }

  return entry;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
