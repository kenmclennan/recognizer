import {
  AcceptConfigUseCase,
  Config,
  type ConfigOptions,
  type ConfigRead,
  ConfigReads,
  type ConfigSection,
  type SensorEntry,
  type SensorRegistration,
  SensorSettings,
  type TestSuite,
} from "@recognizer/core";
import { parse } from "yaml";
import {
  ConfigSchemaAdapter,
  schemaMessages,
} from "./adapters/plugins/config-schema-adapter.js";
import { InputError } from "./errors.js";

export {
  type Config,
  type ConfigOptions,
  type ConfigRead,
  ConfigReads,
  type ConfigSection,
  type SensorEntry,
  type SensorRegistration,
  SensorSettings,
  schemaMessages,
  type TestSuite,
};

export class ConfigText {
  constructor(private readonly text: string) {}

  parsed(read: ConfigRead, options: ConfigOptions): Config {
    if (!ConfigReads.of(read).readsAnyConfig()) {
      return Config.empty();
    }

    let document: unknown;

    try {
      document = parse(this.text) ?? {};
    } catch (error) {
      throw new InputError([
        `config is not valid YAML: ${(error as Error).message}`,
      ]);
    }

    const acceptance = new AcceptConfigUseCase({
      configSchema: new ConfigSchemaAdapter(),
      json: JSON,
    }).execute(document, read, options);

    if (acceptance.status === "refused") {
      throw new InputError(acceptance.messages);
    }

    return acceptance.config;
  }
}

export function parseConfig(
  text: string,
  read: ConfigRead = "all",
  options: ConfigOptions = {},
): Config {
  return new ConfigText(text).parsed(read, options);
}
