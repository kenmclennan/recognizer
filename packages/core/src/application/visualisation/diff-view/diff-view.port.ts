import type { Repository } from "../../../domain/repository.js";
import type { CommitId } from "../../../domain/shared/commit-id.value-object.js";
import type { Git } from "../../../domain/shared/git.port.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type {
  ChangedFile,
  Changes,
} from "../../../domain/visualisation/changes.port.js";
import type { ViewRepository } from "../../../domain/visualisation/view.repository.js";

export interface DiffViewRequest {
  readonly root: RepositoryRoot;
  readonly name: string | undefined;
}

export interface ViewDiffed {
  readonly view: string;
  readonly range: string;
  readonly baseCommit: CommitId;
  readonly headCommit: CommitId;
  readonly modules: ChangedFile[];
  readonly unmatched: number;
}

export interface DiffView {
  execute(request: DiffViewRequest): ViewDiffed;
}

export interface DiffViewPorts {
  readonly views: ViewRepository;
  readonly git: Git;
  readonly changes: Changes;
  freshRepository(root: RepositoryRoot): Repository;
}
