import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";

export interface SeedScanBaseline {
  execute(root: RepositoryRoot): boolean;
}
