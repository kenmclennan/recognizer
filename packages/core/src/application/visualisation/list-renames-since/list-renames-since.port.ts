import type { CommitId } from "../../../domain/shared/commit-id.value-object.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";

export interface RenamedFile {
  readonly from: string;
  readonly to: string;
}

export interface ListRenamesSince {
  execute(root: RepositoryRoot, commit: CommitId): RenamedFile[];
}
