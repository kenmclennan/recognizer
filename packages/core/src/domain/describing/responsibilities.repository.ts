import type { RepositoryRoot } from "../shared/repository-root.value-object.js";
import type { Responsibilities } from "./responsibilities.entity.js";
import type { ResponsibilitiesDigest } from "./responsibilities-digest.value-object.js";

export interface StampedResponsibilities {
  readonly responsibilities: Responsibilities;
  readonly modifiedAtMs: number | null;
}

export interface ResponsibilitiesRepository {
  read(root: RepositoryRoot): Responsibilities;
  readWithTime(root: RepositoryRoot): StampedResponsibilities;
  write(root: RepositoryRoot, responsibilities: Responsibilities): void;
  digest(root: RepositoryRoot): ResponsibilitiesDigest;
}
