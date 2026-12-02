export interface ConfigSchema {
  readonly sensorNames: readonly string[];
  check(document: unknown): string[] | null;
}
