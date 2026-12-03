import type { Repository } from "../../../domain/repository.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type { Caller } from "../../../domain/visualisation/caller-index.value-object.js";

export interface AskCallersRequest {
  readonly root: RepositoryRoot;
  readonly module: string;
  readonly name: string;
}

export interface CallersAnswer {
  readonly module: string;
  readonly name: string;
  readonly constructed: boolean;
  readonly callers: Caller[];
}

export interface AskCallers {
  execute(request: AskCallersRequest): CallersAnswer;
}

export interface AskCallersPorts {
  freshRepository(root: RepositoryRoot): Repository;
}
