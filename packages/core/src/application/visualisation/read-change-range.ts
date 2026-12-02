import type { Git, NameStatusEntry } from "../../domain/shared/git.port.js";
import { RepositoryRoot } from "../../domain/shared/repository-root.value-object.js";
import { ViewRange } from "../../domain/visualisation/view-range.js";

export interface ChangeRange {
  baseCommit: string | null;
  headCommit: string | null;
  merged: boolean;
  changes: readonly NameStatusEntry[];
}

export function readChangeRange(
  ports: { git: Git },
  root: string,
  base: string,
  head: string,
): ChangeRange | null {
  const { git } = ports;

  if (
    !ViewRange.isValidRef(base) ||
    !ViewRange.isValidRef(head) ||
    git.commit(RepositoryRoot.of(root)) === null
  ) {
    return null;
  }

  const baseCommit = git.resolveRef(RepositoryRoot.of(root), base);
  const headCommit = git.resolveRef(RepositoryRoot.of(root), head);

  if (baseCommit === null || headCommit === null) {
    return { baseCommit, headCommit, merged: false, changes: [] };
  }

  const merged =
    headCommit !== baseCommit &&
    git.isAncestor(RepositoryRoot.of(root), headCommit, baseCommit);
  const changes = git.nameStatus(
    RepositoryRoot.of(root),
    baseCommit,
    headCommit,
  );

  return changes === null ? null : { baseCommit, headCommit, merged, changes };
}
