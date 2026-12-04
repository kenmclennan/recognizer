import type { Config, SensorEntry } from "@recognizer/core";

export interface SuiteWire {
  name: string;
  language: string;
  directory: string;
  command: string;
  activate?: string;
  env?: Record<string, string>;
  runner?: string;
  [key: string]: unknown;
}

export interface ConfigWire {
  scanners?: Record<string, string>;
  sensors?: Record<string, Record<string, unknown> | "off">;
  tests?: SuiteWire[];
}

export class ConfigWireMapping {
  constructor(private readonly config: Config) {}

  wire(): ConfigWire {
    const scanners = this.config.scanners();
    const sensors = this.config.sensors();
    const suites = this.config.suites();

    return {
      ...(scanners === undefined ? {} : { scanners: { ...scanners } }),
      ...(sensors === undefined
        ? {}
        : {
            sensors: Object.fromEntries(
              Object.entries(sensors).map(([name, entry]) => [
                name,
                this.sensor(entry),
              ]),
            ),
          }),
      ...(suites === undefined
        ? {}
        : {
            tests: suites.map((suite) => ({
              ...suite,
              ...(suite.env === undefined ? {} : { env: { ...suite.env } }),
            })),
          }),
    };
  }

  private sensor(entry: SensorEntry): Record<string, unknown> | "off" {
    return entry === "off" ? entry : { ...entry };
  }
}
