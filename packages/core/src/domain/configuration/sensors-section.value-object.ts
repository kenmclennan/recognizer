import { SensorConfigEntry } from "./sensor-config-entry.value-object.js";

export class SensorsSection {
  private constructor(private readonly document: unknown) {}

  static of(document: unknown): SensorsSection {
    return new SensorsSection(document);
  }

  private isPlainObject(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
  }

  private sensors(): Record<string, unknown> | null {
    return this.isPlainObject(this.document) &&
      this.isPlainObject(this.document.sensors)
      ? this.document.sensors
      : null;
  }

  names(): string[] {
    return Object.keys(this.sensors() ?? {});
  }

  entry(name: string): SensorConfigEntry {
    return new SensorConfigEntry(this.sensors()?.[name]);
  }
}
