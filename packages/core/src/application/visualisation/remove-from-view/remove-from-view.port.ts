import type { Repository } from "../../../domain/repository.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type { ViewRepository } from "../../../domain/visualisation/view.repository.js";
import type { ViewMutation } from "../../../domain/visualisation/view-edit.value-object.js";

export interface RemoveFromViewRequest {
  readonly root: RepositoryRoot;
  readonly name: string | undefined;
  readonly path: string;
  readonly fold: boolean;
  readonly focus: boolean;
  readonly rule: string | undefined;
  readonly within: string | undefined;
}

export interface RemoveFromView {
  execute(request: RemoveFromViewRequest): ViewMutation;
}

export interface RemoveFromViewPorts {
  readonly views: ViewRepository;
  freshRepository(root: RepositoryRoot): Repository;
}
