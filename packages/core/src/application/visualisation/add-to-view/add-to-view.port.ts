import type { Repository } from "../../../domain/repository.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type { ViewRepository } from "../../../domain/visualisation/view.repository.js";
import type { ViewMutation } from "../../../domain/visualisation/view-edit.value-object.js";

export interface AddToViewRequest {
  readonly root: RepositoryRoot;
  readonly name: string | undefined;
  readonly paths: string[];
  readonly change: string | undefined;
  readonly from: string | undefined;
}

export interface AddToView {
  execute(request: AddToViewRequest): ViewMutation;
}

export interface AddToViewPorts {
  readonly views: ViewRepository;
  freshRepository(root: RepositoryRoot): Repository;
}
