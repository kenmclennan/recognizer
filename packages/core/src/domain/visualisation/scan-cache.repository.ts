import type { RepositoryRoot } from "../shared/repository-root.value-object.js";

export interface ScanFileText {
  readonly file: string;
  readonly text: string;
}

export interface ScanCacheRepository {
  read(root: RepositoryRoot): readonly ScanFileText[];
}
