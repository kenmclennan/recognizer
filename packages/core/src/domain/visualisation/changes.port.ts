import type { Repository } from "../repository.js";
import type { RepositoryRoot } from "../shared/repository-root.value-object.js";
import type { ViewChange } from "./view.entity.js";

export interface ChangedFile {
  readonly id: string;
  readonly mark: string;
  readonly box: string;
  readonly from?: string;
}

export interface ChangeMarks {
  readonly files: ChangedFile[];
  readonly unmatched: number;
}

export interface Changes {
  marks(
    root: RepositoryRoot,
    change: ViewChange,
    repository: Repository,
    base: Repository | null,
  ): ChangeMarks | null;
}
