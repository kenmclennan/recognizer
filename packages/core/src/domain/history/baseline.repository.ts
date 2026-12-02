import type { RepositoryRoot } from "../shared/repository-root.value-object.js";
import type { Baseline } from "./baseline.entity.js";
import type { BaselineDigest } from "./baseline-digest.value-object.js";

export interface BaselineRepository {
  load(root: RepositoryRoot): Baseline;
  save(root: RepositoryRoot, baseline: Baseline): void;
  digest(root: RepositoryRoot): BaselineDigest;
}
