import type { CommitId } from "../../../domain/shared/commit-id.value-object.js";
import type { Git } from "../../../domain/shared/git.port.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type {
  ListRenamesSince,
  RenamedFile,
} from "./list-renames-since.port.js";

export class ListRenamesSinceUseCase implements ListRenamesSince {
  constructor(private readonly git: Git) {}

  execute(root: RepositoryRoot, commit: CommitId): RenamedFile[] {
    return [...this.git.renamesSince(root, commit)].map(([from, to]) => ({
      from,
      to,
    }));
  }
}
