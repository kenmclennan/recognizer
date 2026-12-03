import type { PathStep } from "../../../domain/neighbours.js";
import type { Repository } from "../../../domain/repository.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";

export interface AskPathRequest {
  readonly root: RepositoryRoot;
  readonly from: string;
  readonly to: string;
}

export interface PathAnswer {
  readonly from: string;
  readonly to: string;
  readonly steps: PathStep[] | null;
}

export interface AskPath {
  execute(request: AskPathRequest): PathAnswer;
}

export interface AskPathPorts {
  freshRepository(root: RepositoryRoot): Repository;
}
