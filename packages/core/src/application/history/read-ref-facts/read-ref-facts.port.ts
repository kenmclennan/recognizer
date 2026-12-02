import type { NameStatusEntry } from "../../../domain/shared/git.port.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";

export interface RefFacts {
  readonly ref: string;
  readonly mergeBase: string | null;
  readonly behind: number | null;
  readonly ahead: number | null;
  readonly changes: readonly NameStatusEntry[] | null;
}

export interface ReadRefFacts {
  execute(
    root: RepositoryRoot,
    refs: readonly string[],
    changesLimit?: number,
  ): Promise<RefFacts[]>;
}
