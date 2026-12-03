import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type { ViewRepository } from "../../../domain/visualisation/view.repository.js";
export interface RenameViewRequest {
  readonly root: RepositoryRoot;
  readonly from: string | undefined;
  readonly to: string | undefined;
}

export interface ViewRenamed {
  readonly from: string;
  readonly to: string;
}

export interface RenameView {
  execute(request: RenameViewRequest): ViewRenamed;
}

export interface RenameViewPorts {
  readonly views: ViewRepository;
}
