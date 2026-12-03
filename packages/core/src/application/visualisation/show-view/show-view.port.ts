import type { Repository } from "../../../domain/repository.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type {
  ResolvedView,
  View,
} from "../../../domain/visualisation/view.entity.js";
import type { ViewRepository } from "../../../domain/visualisation/view.repository.js";

export interface ShowViewRequest {
  readonly root: RepositoryRoot;
  readonly name: string | undefined;
}

export interface ViewShown {
  readonly name: string;
  readonly view: View;
  readonly resolved: ResolvedView;
  readonly warnings: string[];
}

export interface ShowView {
  execute(request: ShowViewRequest): ViewShown;
}

export interface ShowViewPorts {
  readonly views: ViewRepository;
  freshRepository(root: RepositoryRoot): Repository;
}
