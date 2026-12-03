export class SensorConfigEntry {
  constructor(private readonly value: unknown) {}

  isSettingsMapping(): boolean {
    return this.mapping() !== null;
  }

  mapping(): Record<string, unknown> | null {
    const value = this.value;

    if (
      typeof value !== "object" ||
      value === null ||
      Array.isArray(value) ||
      "command" in value
    ) {
      return null;
    }

    return value as Record<string, unknown>;
  }

  command(): unknown[] | null {
    const value = this.value;

    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      return null;
    }

    const command = (value as { command?: unknown }).command;

    return Array.isArray(command) ? command : null;
  }

  settings(): Record<string, unknown> {
    const { manifest: _manifest, ...settings } = this.mapping() ?? {};

    return settings;
  }
}
