import type { NeighboursAnswer } from "../../../domain/neighbours.js";
import type { Repository } from "../../../domain/repository.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";

export interface AskUsesRequest {
  readonly root: RepositoryRoot;
  readonly module: string;
}

export interface AskUses {
  execute(request: AskUsesRequest): NeighboursAnswer;
}

export interface AskUsesPorts {
  freshRepository(root: RepositoryRoot): Repository;
}
