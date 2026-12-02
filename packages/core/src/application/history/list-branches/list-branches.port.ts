import type { BranchRow } from "../../../domain/history/history-log.value-object.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";

export interface BranchesReply {
  readonly defaultRef: string | null;
  readonly total: number;
  readonly rows: BranchRow[];
  readonly skipped: number;
}

export interface ListBranches {
  execute(root: RepositoryRoot): Promise<BranchesReply>;
}
