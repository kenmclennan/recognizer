import type { CommitId } from "../../../domain/shared/commit-id.value-object.js";
import type { NameStatusEntry } from "../../../domain/shared/git.port.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type { ViewRange } from "../../../domain/visualisation/view-range.value-object.js";

export interface ChangeRange {
  readonly baseCommit: CommitId | null;
  readonly headCommit: CommitId | null;
  readonly merged: boolean;
  readonly changes: readonly NameStatusEntry[];
}

export interface ReadChangeRange {
  execute(root: RepositoryRoot, range: ViewRange): ChangeRange | null;
}
