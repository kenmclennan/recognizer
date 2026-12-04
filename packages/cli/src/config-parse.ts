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

export interface DuplicationInput {
  threshold?: number;
  min_lines?: number;
  pair_min_lines?: number;
  min_nodes?: number;
}

export interface StructureSettingsInput {
  duplication?: false | DuplicationInput;
  warnings?: {
    cycle?: boolean;
    unused_exports?: boolean;
    private_imports?: boolean;
    long_function?: boolean | { limit: number };
    complexity?: boolean | { limit: number };
    orphan?:
      | boolean
      | { entry_points?: string[]; entry_annotations?: string[] };
  };
}

export function parseConfig(
  text: string,
  read: ConfigRead = "all",
  options: ConfigOptions = {},
): Config {
  if (!ConfigReads.of(read).readsAnyConfig()) {
    return Config.empty();
  }

  let document: unknown;

  try {
    document = parse(text) ?? {};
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
