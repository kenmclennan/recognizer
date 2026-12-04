import { InvalidEntity } from "../invalid-entity.js";
import type { Config, TestSuite } from "./config.value-object.js";
import type { JsonText } from "./json-text.port.js";

type SettingsOutcome = Record<string, unknown> | InvalidEntity;

export class ConfigDocument {
  private constructor(
    readonly config: Config,
    private readonly settings: ReadonlyMap<string, SettingsOutcome>,
  ) {}

  static of(config: Config, json: JsonText): ConfigDocument {
    const settings = new Map<string, SettingsOutcome>();

    for (const name of Object.keys(config.sensors() ?? {})) {
      settings.set(name, ConfigDocument.settingsOf(config, name, json));
    }

    return new ConfigDocument(config, settings);
  }

  sensorSettings(name: string): Record<string, unknown> {
    const outcome = this.settings.get(name) ?? {};

    if (outcome instanceof InvalidEntity) {
      throw outcome;
    }

    return outcome;
  }

  suites(): readonly TestSuite[] | undefined {
    return this.config.suites();
  }

  private static settingsOf(
    config: Config,
    name: string,
    json: JsonText,
  ): SettingsOutcome {
    try {
      return config.sensorSettings(name, json);
    } catch (error) {
      if (error instanceof InvalidEntity) {
        return error;
      }

      throw error;
    }
  }
}
