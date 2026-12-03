import type { Repository } from "../../../domain/repository.js";

export interface FreshStructure {
  repository: Repository;
  scanned: boolean;
}

export interface ReadFreshStructure {
  fresh(root: string): FreshStructure;
}
