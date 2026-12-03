import type { Repository } from "../../../domain/repository.js";
import type { Git } from "../../../domain/shared/git.port.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type { StaleReason } from "../../../domain/visualisation/stale-reason.value-object.js";
import type { ViewChange } from "../../../domain/visualisation/view.entity.js";
import type { ViewRepository } from "../../../domain/visualisation/view.repository.js";

export interface ListViewsRequest {
  readonly root: RepositoryRoot;
}

export type ViewListing =
  | { readonly name: string; readonly error: string }
  | {
      readonly name: string;
      readonly title?: string;
      readonly description: string;
      readonly commit: string | null;
      readonly steps: number;
      readonly change?: ViewChange;
      readonly plan?: true;
      readonly stale: StaleReason[];
    };

export interface ListViews {
  execute(request: ListViewsRequest): ViewListing[];
}

export interface ListViewsPorts {
  readonly views: ViewRepository;
  readonly git: Git;
  freshRepository(root: RepositoryRoot): Repository;
}
