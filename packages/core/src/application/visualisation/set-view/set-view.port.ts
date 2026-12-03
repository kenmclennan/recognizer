import type { Repository } from "../../../domain/repository.js";
import type { Git } from "../../../domain/shared/git.port.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type { ViewRepository } from "../../../domain/visualisation/view.repository.js";
import type { ViewMutation } from "../../../domain/visualisation/view-edit.value-object.js";

export interface SetViewRequest {
  readonly root: RepositoryRoot;
  readonly name: string | undefined;
  readonly change: string | undefined;
  readonly title: string | undefined;
  readonly description: string | undefined;
  readonly plan: boolean;
  readonly noPlan: boolean;
}

export interface SetView {
  execute(request: SetViewRequest): ViewMutation;
}

export interface SetViewPorts {
  readonly views: ViewRepository;
  readonly git: Git;
  freshRepository(root: RepositoryRoot): Repository;
}
