import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";

export interface SeedScanBaseline {
  execute(key: string, root: RepositoryRoot): boolean;
}
