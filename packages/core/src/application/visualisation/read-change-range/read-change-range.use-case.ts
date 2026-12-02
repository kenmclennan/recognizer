import type { Git } from "../../../domain/shared/git.port.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type { ViewRange } from "../../../domain/visualisation/view-range.value-object.js";
import type { ChangeRange, ReadChangeRange } from "./read-change-range.port.js";

export class ReadChangeRangeUseCase implements ReadChangeRange {
  constructor(private readonly git: Git) {}

  execute(root: RepositoryRoot, range: ViewRange): ChangeRange | null {
    if (this.git.commit(root) === null) {
      return null;
    }

    const baseCommit = this.git.resolveRef(root, range.base);
    const headCommit = this.git.resolveRef(root, range.head);

    if (baseCommit === null || headCommit === null) {
      return { baseCommit, headCommit, merged: false, changes: [] };
    }

    const merged =
      headCommit !== baseCommit &&
      this.git.isAncestor(root, headCommit, baseCommit);
    const changes = this.git.nameStatus(root, baseCommit, headCommit);

    return changes === null
      ? null
      : { baseCommit, headCommit, merged, changes };
  }
}
