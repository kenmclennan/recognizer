import type { CachedScansState } from "../../../domain/scanning/cached-scans.value-object.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";

export interface ReadCachedScans {
  stateOf(root: RepositoryRoot, languages: readonly string[]): CachedScansState;
}
