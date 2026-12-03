import type { Repository } from "../../../domain/repository.js";
import type { Git } from "../../../domain/shared/git.port.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type { StaleReason } from "../../../domain/visualisation/stale-reason.value-object.js";
import type {
  FixedPick,
  UnresolvedStep,
} from "../../../domain/visualisation/view.entity.js";
import type { ViewRepository } from "../../../domain/visualisation/view.repository.js";

export interface CheckViewsRequest {
  readonly root: RepositoryRoot;
  readonly name: string | undefined;
  readonly fix: boolean;
}

export interface CheckedStep extends UnresolvedStep {
  readonly renamedTo: string | null;
}

export interface CheckedView {
  readonly name: string;
  readonly ok: boolean;
  readonly error?: string;
  readonly unresolved: CheckedStep[];
  readonly fixed: FixedPick[];
  readonly warnings: string[];
  readonly stale: StaleReason[];
}

export interface CheckViews {
  execute(request: CheckViewsRequest): CheckedView[];
}

export interface CheckViewsPorts {
  readonly views: ViewRepository;
  readonly git: Git;
  freshRepository(root: RepositoryRoot): Repository;
}
