import type { Repository } from "../../../domain/repository.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type { ViewRepository } from "../../../domain/visualisation/view.repository.js";
import type { ViewMutation } from "../../../domain/visualisation/view-edit.value-object.js";

export interface FoldViewRequest {
  readonly root: RepositoryRoot;
  readonly name: string | undefined;
  readonly folder: string;
}

export interface FoldView {
  execute(request: FoldViewRequest): ViewMutation;
}

export interface FoldViewPorts {
  readonly views: ViewRepository;
  freshRepository(root: RepositoryRoot): Repository;
}
