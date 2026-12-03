import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type { ViewRepository } from "../../../domain/visualisation/view.repository.js";
export interface LookUpViewRequest {
  readonly root: RepositoryRoot;
  readonly name: string;
}

export interface ViewLookup {
  readonly valid: boolean;
  readonly exists: boolean;
}

export interface LookUpView {
  execute(request: LookUpViewRequest): ViewLookup;
}

export interface LookUpViewPorts {
  readonly views: ViewRepository;
}
