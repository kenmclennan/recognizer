import type { Repository } from "../repository.js";
import type { RepositoryRoot } from "../shared/repository-root.value-object.js";
import type { ScanLanguage } from "./scan-language.value-object.js";

export interface StructureRepository {
  exists(root: RepositoryRoot): boolean;
  read(root: RepositoryRoot): Repository;
  save(root: RepositoryRoot, language: ScanLanguage, scanned: Repository): void;
  discard(root: RepositoryRoot, language: ScanLanguage): boolean;
}
