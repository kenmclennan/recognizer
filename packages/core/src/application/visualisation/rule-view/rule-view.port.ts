import type { Repository } from "../../../domain/repository.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type { ViewRepository } from "../../../domain/visualisation/view.repository.js";
import type { ViewMutation } from "../../../domain/visualisation/view-edit.value-object.js";

export interface RuleViewRequest {
  readonly root: RepositoryRoot;
  readonly name: string | undefined;
  readonly folder: string | undefined;
  readonly uses: string | undefined;
  readonly usedBy: string | undefined;
  readonly within: string | undefined;
  readonly usage: string;
}

export interface RuleView {
  execute(request: RuleViewRequest): ViewMutation;
}

export interface RuleViewPorts {
  readonly views: ViewRepository;
  freshRepository(root: RepositoryRoot): Repository;
}
