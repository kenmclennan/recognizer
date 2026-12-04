import {
  type ConfigKeyEntry,
  type ConfigKeys,
  CoreKeys,
} from "@recognizer/core";

export class ConfigKeysAdapter implements ConfigKeys {
  entries(): ConfigKeyEntry[] {
    return new CoreKeys().schema().keys.map((entry) => ({
      key: entry.key,
      ...(entry.default === undefined ? {} : { default: entry.default }),
    }));
  }
}
