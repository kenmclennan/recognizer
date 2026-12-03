export interface SensorRequest {
  readonly name: string;
  readonly suites?: readonly string[];
}

export interface ScopeFile {
  readonly file: string;
  readonly names: readonly string[];
}
