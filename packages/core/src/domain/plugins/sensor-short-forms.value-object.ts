import { SensorConfigEntry } from "../configuration/sensor-config-entry.value-object.js";
import { PluginProgram } from "./plugin-program.value-object.js";
import { SensorCommand } from "./sensor-command.value-object.js";

export class SensorShortForms {
  constructor(private readonly entries: Record<string, unknown> | undefined) {}

  expanded(): Record<string, unknown> | undefined {
    if (this.entries === undefined) {
      return this.entries;
    }

    return Object.fromEntries(
      Object.entries(this.entries).map(([name, entry]) => {
        const mapping = new SensorConfigEntry(entry).mapping();

        return mapping === null
          ? [name, entry]
          : [name, this.expandedEntry(name, mapping)];
      }),
    );
  }

  private expandedEntry(
    name: string,
    entry: Record<string, unknown>,
  ): Record<string, unknown> {
    return {
      command: SensorCommand.running(
        [new PluginProgram("sensor", name).text()],
        entry,
      ).list(),
    };
  }
}

export class ExpandedConfig {
  constructor(private readonly document: unknown) {}

  value(): unknown {
    const document = this.document;

    if (
      typeof document !== "object" ||
      document === null ||
      Array.isArray(document)
    ) {
      return document;
    }

    const record = document as Record<string, unknown>;
    const sensors = new SensorShortForms(
      record.sensors as Record<string, unknown> | undefined,
    ).expanded();

    return {
      ...record,
      ...(sensors === undefined ? {} : { sensors }),
    };
  }
}
