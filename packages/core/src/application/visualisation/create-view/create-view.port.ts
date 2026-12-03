import type { Repository } from "../../../domain/repository.js";
import type { Git } from "../../../domain/shared/git.port.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type { ViewRepository } from "../../../domain/visualisation/view.repository.js";
import type { ViewMutation } from "../../../domain/visualisation/view-edit.value-object.js";
import type { Windows } from "../../../domain/visualisation/windows.port.js";

export interface CreateViewRequest {
  readonly root: RepositoryRoot;
  readonly name: string | undefined;
  readonly description: string | undefined;
  readonly change: string | undefined;
  readonly plan: boolean;
  readonly fromWindow: string | undefined;
}

export interface CreateView {
  execute(request: CreateViewRequest): ViewMutation;
}

export interface CreateViewPorts {
  readonly views: ViewRepository;
  readonly git: Git;
  readonly windows: Windows;
  freshRepository(root: RepositoryRoot): Repository;
}
