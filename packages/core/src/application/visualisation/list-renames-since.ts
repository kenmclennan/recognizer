import { CommitId } from "../../domain/shared/commit-id.value-object.js";
import type { Git } from "../../domain/shared/git.port.js";
import { RepositoryRoot } from "../../domain/shared/repository-root.value-object.js";

export interface RenamedFile {
  from: string;
  to: string;
}

export function listRenamesSince(
  ports: { git: Git },
  root: string,
  commit: string,
): RenamedFile[] {
  const id = CommitId.parse(commit);

  if (id === null) {
    return [];
  }

  return [...ports.git.renamesSince(RepositoryRoot.of(root), id)].map(
    ([from, to]) => ({
      from,
      to,
    }),
  );
}
