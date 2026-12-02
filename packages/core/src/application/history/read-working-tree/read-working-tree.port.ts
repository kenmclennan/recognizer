import type { WorkingTreeEntry } from "../../../domain/shared/git.port.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";

export interface WorkingTreeReply {
  readonly entries: readonly WorkingTreeEntry[];
}

export interface ReadWorkingTree {
  execute(root: RepositoryRoot): Promise<WorkingTreeReply>;
}
