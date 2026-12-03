import type { RepositoryRoot } from "../shared/repository-root.value-object.js";

export interface ScopeFiles {
  readonly modules?: string;
  readonly suites?: string;
  remove(): void;
}

export interface ScopeStaging {
  stage(
    repository: RepositoryRoot,
    kind: string,
    modules: string[] | undefined,
    suites: unknown | undefined,
  ): ScopeFiles;
}
