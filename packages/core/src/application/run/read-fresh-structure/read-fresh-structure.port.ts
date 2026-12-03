import type { Repository } from "../../../domain/repository.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";

export interface FreshStructure {
  repository: Repository;
  scanned: boolean;
}

export interface ReadFreshStructure {
  fresh(root: RepositoryRoot): FreshStructure;
}
