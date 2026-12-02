import { sensorProgramName } from "../sensor-program.js";
import { SensorRunCommand } from "./sensor-run-command.value-object.js";

export interface ExpandedConfig {
  readonly sensors?: Record<string, unknown>;
}

export class SensorShortForms {
  private constructor(
    private readonly entries: Record<string, unknown> | undefined,
  ) {}

  static of(entries: Record<string, unknown> | undefined): SensorShortForms {
    return new SensorShortForms(entries);
  }

  private isSettingsMapping(value: unknown): value is Record<string, unknown> {
    return (
      typeof value === "object" &&
      value !== null &&
      !Array.isArray(value) &&
      !("command" in value)
    );
  }

  private expandedEntry(
    name: string,
    entry: Record<string, unknown>,
  ): Record<string, unknown> {
    return {
      command: SensorRunCommand.of([sensorProgramName(name)], entry).words(),
    };
  }

  expanded(): Record<string, unknown> | undefined {
    if (this.entries === undefined) {
      return this.entries;
    }

    return Object.fromEntries(
      Object.entries(this.entries).map(([name, entry]) =>
        this.isSettingsMapping(entry)
          ? [name, this.expandedEntry(name, entry)]
          : [name, entry],
      ),
    );
  }
}
