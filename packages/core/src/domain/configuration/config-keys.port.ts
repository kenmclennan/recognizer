export interface ConfigKeyEntry {
  readonly key: string;
  readonly default?: unknown;
}

export interface ConfigKeys {
  entries(): ConfigKeyEntry[];
}
