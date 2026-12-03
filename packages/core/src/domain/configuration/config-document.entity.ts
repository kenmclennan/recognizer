import {
  type Config,
  SensorSettings,
  type TestSuite,
} from "./config.entity.js";
import type { JsonText } from "./json-text.port.js";

export class ConfigDocument {
  private constructor(
    readonly values: Config,
    private readonly json: JsonText,
  ) {}

  static of(values: Config, json: JsonText): ConfigDocument {
    return new ConfigDocument(values, json);
  }

  sensorSettings(name: string): Record<string, unknown> {
    return SensorSettings.of(this.values, name, this.json).values();
  }

  suites(): readonly TestSuite[] | undefined {
    return this.values.tests;
  }
}
