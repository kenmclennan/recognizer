import type { NeighboursAnswer } from "../../../domain/neighbours.js";
import type { Repository } from "../../../domain/repository.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";

export interface AskUsedByRequest {
  readonly root: RepositoryRoot;
  readonly module: string;
}

export interface AskUsedBy {
  execute(request: AskUsedByRequest): NeighboursAnswer;
}

export interface AskUsedByPorts {
  freshRepository(root: RepositoryRoot): Repository;
}
