export interface ScopeFiles {
  readonly modules?: string;
  readonly suites?: string;
  remove(): void;
}

export interface ScopeStaging {
  stage(
    repository: string,
    kind: string,
    modules: string[] | undefined,
    suites: unknown | undefined,
  ): ScopeFiles;
}
