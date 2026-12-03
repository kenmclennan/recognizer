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

    const { baseCommit, headCommit, merged } = range.facts(root, this.git);

    if (baseCommit === null || headCommit === null) {
      return { baseCommit, headCommit, merged: false, changes: [] };
    }

    const changes = this.git.nameStatus(
      root,
      baseCommit.value,
      headCommit.value,
    );

    return changes === null
      ? null
      : { baseCommit, headCommit, merged, changes };
  }
}
