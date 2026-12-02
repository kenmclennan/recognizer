import type { Git } from "../../../domain/shared/git.port.js";
import { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type { ChangeFacts } from "../../../domain/visualisation/stale-reason.js";
import type { ViewChange } from "../../../domain/visualisation/view.js";

export function changeFacts(
  git: Git,
  root: string,
  change: ViewChange,
): ChangeFacts {
  const headCommit = git.resolveRef(RepositoryRoot.of(root), change.head);
  const baseCommit = git.resolveRef(RepositoryRoot.of(root), change.base);
  const merged =
    headCommit !== null &&
    baseCommit !== null &&
    headCommit !== baseCommit &&
    git.isAncestor(RepositoryRoot.of(root), headCommit, baseCommit);

  return { headCommit, baseCommit, merged };
}
