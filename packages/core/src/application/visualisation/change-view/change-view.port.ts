import type { Repository } from "../../../domain/repository.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type { ViewRepository } from "../../../domain/visualisation/view.repository.js";
import type { ViewMutation } from "../../../domain/visualisation/view-edit.value-object.js";

export interface ChangeViewRequest {
  readonly root: RepositoryRoot;
  readonly name: string | undefined;
  readonly target: string;
  readonly kind: string | undefined;
  readonly clear: boolean;
  readonly from: string | undefined;
  readonly usage: string;
}

export interface ChangeView {
  execute(request: ChangeViewRequest): ViewMutation;
}

export interface ChangeViewPorts {
  readonly views: ViewRepository;
  freshRepository(root: RepositoryRoot): Repository;
}
