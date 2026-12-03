import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type { ViewRepository } from "../../../domain/visualisation/view.repository.js";
export interface RemoveViewRequest {
  readonly root: RepositoryRoot;
  readonly name: string | undefined;
}

export interface ViewRemoved {
  readonly view: string;
  readonly removed: true;
}

export interface RemoveView {
  execute(request: RemoveViewRequest): ViewRemoved;
}

export interface RemoveViewPorts {
  readonly views: ViewRepository;
}
